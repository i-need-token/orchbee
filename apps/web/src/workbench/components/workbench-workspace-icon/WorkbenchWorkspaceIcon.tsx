import type { ReactNode } from 'react';

import { NavigationIcon } from '../../../navigation-icon';
import { useReadWorkspaceIcon } from '../../contexts/workspace-icon-context';

interface WorkbenchWorkspaceIconProps {
	readonly workspaceId: string;
}

/**
 * A Workspace's own icon before its name, where a heading names the Workspace: the icon the Sidebar
 * shows for it, at the size it has there. Nothing where the Workspace has none of its own, so the
 * name stands alone.
 */
export function WorkbenchWorkspaceIcon({ workspaceId }: WorkbenchWorkspaceIconProps): ReactNode {
	const view = useReadWorkspaceIcon()(workspaceId);
	return view === null ? null : <NavigationIcon view={view} />;
}
