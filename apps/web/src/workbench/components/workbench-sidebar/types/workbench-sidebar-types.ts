import type { ActionExecution } from '@orchbee/actions';

import type { NavigationIconPickerMessages } from '../../../../navigation-icon-picker';
import type {
	WorkbenchBranchInput,
	WorkbenchWorktreeCreationInput,
	WorkbenchWorktreeRemovalInput,
	WorkbenchWorktreeResumeInput,
} from '../../../actions/workbench-action-ids';
import type { WorkbenchActionMenuEntry } from '../../../types/workbench-action-menu';
import type {
	WorkbenchNavigationIconChoices,
	WorkbenchNavigationIconTarget,
} from '../../../types/workbench-navigation-icons';
import type { WorkbenchRepositorySurvey } from '../../../types/workbench-repositories';
import type {
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
} from '../../../types/workbench-worktrees';

/** What the Workbench's menus read of Git and the Actions they invoke on what it reports. */
export interface WorkbenchWorktreeCommands {
	/** Adds the worktree of one more repository to a Workspace whose folder holds several. */
	readonly addRepository: (workspaceId: string) => ActionExecution<void>;
	/** The repositories in reach whose branches hold `text`; null where the Session cannot say. */
	readonly branches: (
		workspaceId: string,
		text: string,
	) => Promise<WorkbenchRepositorySurvey | null>;
	readonly create: (input: WorkbenchWorktreeCreationInput) => ActionExecution<void>;
	/** Reads Git in the folder, or where the Workspace stands. */
	readonly discover: (
		workspaceId: string,
		directory?: string,
	) => Promise<WorkbenchWorktreeDiscoveryResult>;
	readonly open: (input: WorkbenchBranchInput) => ActionExecution<void>;
	/** Says why a removal chosen from an earlier answer cannot go on, by Git's answer now. */
	readonly refuse: (cause: WorkbenchWorktreeFailureCause) => void;
	readonly remove: (input: WorkbenchWorktreeRemovalInput) => ActionExecution<void>;
	readonly resume: (input: WorkbenchWorktreeResumeInput) => ActionExecution<void>;
}

/** The icons of the list's Projects and Workspaces, where the Session keeps what people choose. */
export interface SidebarNavigationIcons {
	readonly choices: WorkbenchNavigationIconChoices;
	/** The Project or Workspace whose chooser is open; its row keeps the look of one with a menu open. */
	readonly choosing: WorkbenchNavigationIconTarget | null;
	readonly closeChooser: () => void;
	/** Returns an icon to what it is without a choice. */
	readonly reset: (target: WorkbenchNavigationIconTarget) => void;
	/** Opens the chooser of an icon beside its row. */
	readonly showChooser: (target: WorkbenchNavigationIconTarget) => void;
}

export interface WorkbenchProjectNavigationMessages {
	/** The row of a Project's and a Workspace's menu that opens the chooser of its icon. */
	readonly iconMenu: string;
	/** The row of those menus that returns a changed icon to what it is without a choice. */
	readonly iconMenuReset: string;
	/** The words of that chooser. */
	readonly iconPicker: NavigationIconPickerMessages;
	readonly agentMenuClose: string;
	/** The Agent row's Allow confirmations submenu and its two answers that name no Agent type. */
	readonly agentMenuConfirmations: string;
	readonly agentMenuConfirmationsOff: string;
	readonly agentMenuConfirmationsRun: string;
	readonly agentMenuRename: string;
	readonly workspaceMoveToProject: string;
	readonly workspaceCreateProject: string;
	readonly workspaceUngroup: string;
	readonly cancel: string;
	readonly close: string;
	/** The × tool's tooltip on a Workspace row. */
	readonly closeWorkspace: string;
	readonly collapseProject: string;
	readonly collapseRecents: string;
	readonly create: string;
	readonly createWorkspace: string;
	/** The drop area that ends a Project drag at the end of the list. */
	readonly dropEndOfProjects: string;
	readonly expandProject: string;
	readonly expandRecents: string;
	readonly nameRequired: string;
	readonly nameTooLong: string;
	readonly renameSubmit: string;
	readonly projectMenuDissolve: string;
	readonly projectMenuRename: string;
	readonly projectOptions: string;
	readonly projectRenameTitle: string;
	readonly recents: string;
	readonly workspaceMenuClose: string;
	readonly workspaceMenuNewProject: string;
	readonly workspaceMenuRename: string;
	/**
	 * The second line's word, in place of the changes, while an Orchbee running as administrator
	 * keeps the connections to a Workspace's other machine.
	 */
	readonly workspaceMachineBlocked: string;
	/** The second line's word, in place of the changes, while a Workspace's other machine is disconnected. */
	readonly workspaceMachineDisconnected: string;
	readonly workspaceOptions: string;
	readonly workspaceRenameTitle: string;
}

/**
 * A Workspace a menu creates: in the folder where another stands, in a directory of a Project that
 * the person chooses, or in one of the Project's folders, on the machine whose folder it is.
 */
export type WorkbenchSidebarWorkspaceCreation =
	| { readonly projectId: string; readonly selectDirectory: true }
	| { readonly besideWorkspaceId: string }
	| {
			/** Absent for this computer. */
			readonly machine?: string | undefined;
			readonly path: string;
			readonly projectId: string;
	  };

/** Change machine in a Workspace's menu. */
export interface WorkspaceMachineMenu {
	/**
	 * The entry for `workspace`, which `worktree` says opens a linked worktree; none while the
	 * Session does not hold the Workspace.
	 */
	readonly submenu: (
		workspace: { readonly id: string; readonly name: string },
		worktree: boolean,
	) => WorkbenchActionMenuEntry | undefined;
}

/** What a Workspace's menu starts with: the views and pages that show something of the Workspace. */
export interface WorkspaceFileBarMenu {
	/**
	 * Reveal in File Bar, View Changes and Open Git Graph where the window offers the File Bar, and the
	 * Workspace's page of ports and processes and its usage page where the Session has them.
	 */
	readonly entries: (workspaceId: string) => readonly WorkbenchActionMenuEntry[];
}
