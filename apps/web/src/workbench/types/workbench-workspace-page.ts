/** Where a page a Workspace has one of opened, or stood already. */
export interface WorkbenchWorkspacePageOpened {
	readonly contentId: string;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}
