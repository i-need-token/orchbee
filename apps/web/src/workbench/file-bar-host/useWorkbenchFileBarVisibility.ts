import * as React from 'react';

import { FileBarWorkspaceVisibility } from '../../file-bar';
import type { FileRecordStorage } from '../../file-session';

interface UseWorkbenchFileBarVisibilityOptions {
	/** Where this device keeps each Workspace's state; undefined keeps it for the run alone. */
	readonly storage: FileRecordStorage | undefined;
	/** The Workspace the window shows; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** The Workspaces the window lists, whose states go as they do. */
	readonly workspaceIds: ReadonlySet<string>;
}

interface WorkbenchFileBarVisibility {
	readonly visibility: FileBarWorkspaceVisibility;
	/** Each Workspace's state of its own, by its ID, as the render shows it. */
	readonly workspaces: ReadonlyMap<string, boolean>;
}

/**
 * Whether the File Bar shows docked in each Workspace of the window, which each keeps as its own.
 * Each Workspace the window shows is noted, so it keeps what it showed as the File Bar changes in
 * another, and what the device keeps of a Workspace goes with it.
 */
export function useWorkbenchFileBarVisibility({
	storage,
	workspaceId,
	workspaceIds,
}: UseWorkbenchFileBarVisibilityOptions): WorkbenchFileBarVisibility {
	const visibility = React.useMemo(() => new FileBarWorkspaceVisibility(storage), [storage]);
	const workspaces = React.useSyncExternalStore(visibility.subscribe, visibility.getSnapshot);
	React.useEffect(() => {
		if (workspaceId !== null) visibility.shown(workspaceId);
	}, [visibility, workspaceId]);
	const listedReference = React.useRef({ ids: workspaceIds, visibility });
	React.useEffect(() => {
		const listed = listedReference.current;
		listedReference.current = { ids: workspaceIds, visibility };
		// IDs are unique only within a Session, so those listed with other storage say nothing here.
		if (listed.visibility !== visibility) return;
		visibility.forget([...listed.ids].filter((id) => !workspaceIds.has(id)));
	}, [visibility, workspaceIds]);
	return { visibility, workspaces };
}
