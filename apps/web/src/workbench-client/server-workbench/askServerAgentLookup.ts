import {
	WORKBENCH_PROTOCOL_VERSION,
	type WorkbenchAgentLookup,
	type WorkbenchAgentLookupOutcome,
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/** The Server gives up on an Agent's own list, such as `agy models`, after 15 seconds. */
const REPLY_MILLISECONDS = 20_000;
/** Another machine may have to be reached first, and its files read over the network. */
const REMOTE_REPLY_MILLISECONDS = 60_000;

/**
 * Asks the Server once what an Agent offers in a folder: its start options, its commands or its
 * earlier conversations. Only a Session whose handshake lists the lookup's capability takes it, and a
 * conversation view asks only while it is open. Null where no answer came, as when the Session ended
 * or the answer was lost; the Server's own refusal comes as `failed`.
 */
export async function askServerAgentLookup(
	session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>,
	lookup: WorkbenchAgentLookup,
): Promise<WorkbenchAgentLookupOutcome | null> {
	const requestId = createWorkbenchRequestId();
	const answer = await session.ask(
		{
			kind: 'workbench.agent-lookup',
			lookup,
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
		},
		lookup.machine === 'local' ? REPLY_MILLISECONDS : REMOTE_REPLY_MILLISECONDS,
	);
	if (
		answer.kind !== 'answered' ||
		answer.response.kind !== 'workbench.agent-lookup.result' ||
		answer.response.requestId !== requestId
	) {
		return null;
	}
	const { outcome } = answer.response;
	return outcome.kind === lookup.kind || outcome.kind === 'failed' ? outcome : null;
}
