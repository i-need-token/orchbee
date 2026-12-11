import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

import { findServerPresentationPlacement } from '../server-presentation-lookup';
import type { ServerFilePlaces, ServerMachineReturns } from './ServerFileSessionPort';

/** What the Session publishes, whose Navigation places each Workspace's files. */
interface ServerPublications {
	readonly snapshot: WorkbenchSnapshot;
	subscribe(listener: (snapshot: WorkbenchSnapshot) => void): () => void;
}

const LOCAL = 'local';

/** No machine comes back, as in a window without saved machines. */
const NO_RETURNS: ServerMachineReturns = {
	returnsOf: () => 0,
	subscribe: () => () => undefined,
};

/**
 * Where the Session keeps each Workspace's files, as the Server places the File Bar's calls about
 * it: on the machine of its primary Directory, this computer without one; and each terminal's, on
 * the machine that runs it. They change with each publication, and the machines that come back
 * online with `returns`.
 */
export function createServerFilePlaces(
	session: ServerPublications,
	returns: ServerMachineReturns = NO_RETURNS,
): ServerFilePlaces {
	return {
		machineOf: (id) =>
			workspaceMachine(session.snapshot, id) ??
			findServerPresentationPlacement(session.snapshot, id),
		returnsOf: (machine) => returns.returnsOf(machine),
		subscribe: (listener) => {
			const unpublished = session.subscribe(() => listener());
			const unreturned = returns.subscribe(listener);
			return () => {
				unpublished();
				unreturned();
			};
		},
	};
}

function workspaceMachine(snapshot: WorkbenchSnapshot, workspaceId: string): string | null {
	const { directories, workspaces } = snapshot.navigation;
	const workspace = workspaces.find((each) => each.workspaceId === workspaceId);
	if (workspace === undefined) return null;
	const { primaryDirectoryId } = workspace;
	const directory =
		primaryDirectoryId === null
			? undefined
			: directories.find((each) => each.directoryId === primaryDirectoryId);
	return directory?.machine ?? LOCAL;
}
