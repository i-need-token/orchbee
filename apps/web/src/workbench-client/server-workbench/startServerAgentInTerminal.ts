import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { findServerPresentation } from './server-presentation-lookup';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/** The Server answers once it took the start, before it types anything, so a later answer was lost. */
const REPLY_MILLISECONDS = 10_000;

/**
 * Asks the Server to start an Agent in the terminal a Presentation shows, which already runs: the
 * Server types the start, with the person's launch settings, at an idle prompt of its shell and never
 * into a running program. Only a Session whose handshake lists `agent-typed-start` takes it. True once
 * the Server took the start: why one it took then typed nothing, or why its Agent did not run, follows
 * as the Presentation's `agentStartFailure`. False where it took none or its answer was lost, and
 * nothing asks again.
 */
export async function startServerAgentInTerminal(
	session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>,
	presentationId: TerminalPresentationId,
	providerId: WorkbenchAgentStartProvider,
): Promise<boolean> {
	// The terminal the person chose the Agent for; the Server refuses any other.
	const expectedBinding = findServerPresentation(session.snapshot, presentationId)?.binding ?? null;
	if (expectedBinding === null) return false;
	const requestId = createWorkbenchRequestId();
	let answer: Awaited<ReturnType<ServerWorkbenchSession['ask']>>;
	try {
		answer = await session.ask(
			{
				action: { expectedBinding, kind: 'typed-start', presentationId, providerId },
				kind: 'workbench.panel-agent',
				protocolVersion: WORKBENCH_PROTOCOL_VERSION,
				requestId,
				sessionId: session.snapshot.sessionId,
			},
			REPLY_MILLISECONDS,
		);
	} catch {
		return false;
	}
	if (
		answer.kind !== 'answered' ||
		answer.response.kind !== 'workbench.panel-agent.result' ||
		answer.response.requestId !== requestId
	) {
		return false;
	}
	const { outcome } = answer.response;
	return outcome.kind === 'typed-start-accepted' && outcome.presentationId === presentationId;
}
