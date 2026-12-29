import {
	parseWorkbenchRequest,
	WORKBENCH_PROTOCOL_VERSION,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchBusyTerminals } from '../../workbench';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

type IdleSession = Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>;

/** The Server answers within its four-second budget. */
const WORKSPACE_IDLE_MILLISECONDS = 6_000;

/**
 * Which terminals of a Workspace run something, as the Server would ask about before it closed the
 * Workspace: every one it does not name runs nothing. Null when it gave no answer. Only a Server that
 * lists `workspace-idle` takes it.
 */
export async function readServerBusyTerminals(
	session: IdleSession,
	workspaceId: string,
): Promise<WorkbenchBusyTerminals | null> {
	const requestId = createWorkbenchRequestId();
	let request: Parameters<IdleSession['ask']>[0];
	try {
		// The Workspace is the Client's to name, which the protocol may not admit.
		request = parseWorkbenchRequest({
			kind: 'workbench.workspace-idle',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			workspaceId,
		});
	} catch {
		return null;
	}
	const answer = await session.ask(request, WORKSPACE_IDLE_MILLISECONDS);
	if (
		answer.kind !== 'answered' ||
		answer.response.kind !== 'workbench.workspace-idle.result' ||
		answer.response.requestId !== requestId
	) {
		return null;
	}
	const { outcome } = answer.response;
	switch (outcome.kind) {
		case 'idle':
			return new Map();
		case 'busy':
			return new Map(outcome.members.map(({ presentationId, reason }) => [presentationId, reason]));
		case 'failed':
			return null;
	}
}
