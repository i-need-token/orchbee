import { createContext, useContext } from 'react';

import type { NavigationIconView } from '../../navigation-icon';

/**
 * Tells the icon a Workspace shows, by its identifier. Null where it has none of its own: one
 * outside a Project that nobody gave an icon, and one the Session no longer lists.
 */
export type ReadWorkspaceIcon = (workspaceId: string) => NavigationIconView | null;

/** Where nothing tells the icons, as in a part shown by itself. */
const readNoWorkspaceIcon: ReadWorkspaceIcon = () => null;

/** What tells a Workspace's icon to every place of the window that names the Workspace. */
export const WorkspaceIconContext = createContext<ReadWorkspaceIcon>(readNoWorkspaceIcon);

export function useReadWorkspaceIcon(): ReadWorkspaceIcon {
	return useContext(WorkspaceIconContext);
}
