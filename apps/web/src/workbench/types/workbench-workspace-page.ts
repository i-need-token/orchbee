import type { ActionInvocationSource } from '@orchbee/actions';

import type { WorkbenchActionMenuCommand } from './workbench-action-menu';

/** Where a page a Workspace has one of opened, or stood already. */
export interface WorkbenchWorkspacePageOpened {
	readonly contentId: string;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** The row of a menu that opens such a page of a Workspace, or goes to it. */
export type WorkbenchWorkspacePageRow = (
	workspaceId: string,
	source: ActionInvocationSource,
) => WorkbenchActionMenuCommand;
