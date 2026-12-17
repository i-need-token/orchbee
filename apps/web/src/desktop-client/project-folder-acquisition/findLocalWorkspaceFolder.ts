import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

/** The folder `workspaceId` records on this computer; undefined without one, or on another machine. */
export function findLocalWorkspaceFolder(
	{ navigation }: WorkbenchSnapshot,
	workspaceId: string,
): string | undefined {
	const directoryId = navigation.workspaces.find(
		(workspace) => workspace.workspaceId === workspaceId,
	)?.primaryDirectoryId;
	const directory = navigation.directories.find((each) => each.directoryId === directoryId);
	return directory?.machine === undefined ? directory?.path : undefined;
}
