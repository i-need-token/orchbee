/**
 * Asks the person about what these Workspaces hold that their closing would lose, and answers whether
 * they may close.
 */
export type WorkbenchLeaveWorkspaces = (workspaceIds: readonly string[]) => Promise<boolean>;
