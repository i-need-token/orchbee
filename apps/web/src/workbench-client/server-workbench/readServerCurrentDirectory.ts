import type { WorkbenchPanelTerminal } from '../../workbench';
import {
	parseWorkbenchRequest,
	WORKBENCH_PROTOCOL_VERSION,
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';
import { shownPanelTerminal } from './shownPanelTerminal';

type DirectorySession = Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>;

/** The Server answers within its two-second sampling window. */
const CURRENT_DIRECTORY_MILLISECONDS = 5_000;

/**
 * Where the Workspace's first terminal stands, or the terminal shown in `panel`, as the Server reads
 * it now: the directory its shell reported, else its process's, else the Workspace's own. A Panel
 * the Workspace no longer holds gets no answer, as the Server would refuse it.
 */
export async function readServerCurrentDirectory(
	session: DirectorySession,
	workspaceId: string,
	panel: WorkbenchPanelTerminal | undefined,
): Promise<string | null> {
	const shown =
		panel === undefined ? undefined : shownPanelTerminal(session.snapshot, workspaceId, panel);
	if (shown === null) return null;
	const requestId = createWorkbenchRequestId();
	let request: Parameters<DirectorySession['ask']>[0];
	try {
		// The Workspace is the Client's to name, which the protocol may not admit.
		request = parseWorkbenchRequest({
			kind: 'workbench.current-directory',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			workspaceId,
			...(shown === undefined ? {} : { panel: shown }),
		});
	} catch {
		return null;
	}
	const answer = await session.ask(request, CURRENT_DIRECTORY_MILLISECONDS);
	return answer.kind === 'answered' &&
		answer.response.kind === 'workbench.current-directory.result' &&
		answer.response.requestId === requestId &&
		answer.response.outcome.kind === 'observed'
		? answer.response.outcome.directory
		: null;
}
