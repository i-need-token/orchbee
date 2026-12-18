import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceRefusal,
} from '../../agent-conversation-live';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { findServerPresentation } from './server-presentation-lookup';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/** The Server waits a few seconds at most for each key of an intent to show on the Agent's screen. */
const REPLY_MILLISECONDS = 30_000;
/** The most text one intent types, in UTF-8 bytes. */
const TEXT_BYTES = 6 * 1024;

const CONFIRMED: LiveInterfaceOutcome = { kind: 'confirmed' };
const UNKNOWN: LiveInterfaceOutcome = { kind: 'unknown' };

function refused(reason: LiveInterfaceRefusal): LiveInterfaceOutcome {
	return { kind: 'refused', reason };
}

/** Why the Server would not type the text, as its protocol checks it; null where it would. */
function untypable(text: string): LiveInterfaceRefusal | null {
	if (!/[^\p{White_Space}]/u.test(text)) return 'unsendable';
	// A tab and a line break are the only control characters it types.
	if (/[\p{Cc}\uD800-\uDFFF]/u.test(text.replace(/[\t\n]/gu, ''))) return 'unsendable';
	return new TextEncoder().encode(text).length > TEXT_BYTES ? 'too-long' : null;
}

/**
 * Asks the Server to carry out one intent of the person on the screen of the Agent in a Presentation's
 * terminal, while that terminal is still the one they saw. Only a Session whose handshake lists
 * `agent-interface-actions` takes it. An answer lost on the way leaves the outcome unknown, and
 * nothing asks again.
 */
export async function actOnServerAgentInterface(
	session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>,
	presentationId: TerminalPresentationId,
	intent: LiveInterfaceIntent,
): Promise<LiveInterfaceOutcome> {
	// The rest name only what the Session read of the screen, which it takes back as it gave it.
	if (intent.kind === 'send' || intent.kind === 'send-now' || intent.kind === 'write-in') {
		const reason = untypable(intent.text);
		if (reason !== null) return refused(reason);
	}
	const expectedBinding = findServerPresentation(session.snapshot, presentationId)?.binding ?? null;
	if (expectedBinding === null) return refused('terminal-changed');
	const requestId = createWorkbenchRequestId();
	let answer: Awaited<ReturnType<ServerWorkbenchSession['ask']>>;
	try {
		answer = await session.ask(
			{
				action: { expectedBinding, intent, kind: 'interface-act', presentationId },
				kind: 'workbench.panel-agent',
				protocolVersion: WORKBENCH_PROTOCOL_VERSION,
				requestId,
				sessionId: session.snapshot.sessionId,
			},
			REPLY_MILLISECONDS,
		);
	} catch {
		return UNKNOWN;
	}
	if (answer.kind === 'not-submitted') return refused('unavailable');
	if (
		answer.kind !== 'answered' ||
		answer.response.kind !== 'workbench.panel-agent.result' ||
		answer.response.requestId !== requestId
	) {
		return UNKNOWN;
	}
	const { outcome } = answer.response;
	if (outcome.kind === 'failed') {
		switch (outcome.reason) {
			case 'binding-changed':
			case 'not-found':
			case 'unbound':
				return refused('terminal-changed');
			default:
				return refused('unavailable');
		}
	}
	if (outcome.kind !== 'interface-acted' || outcome.presentationId !== presentationId) {
		return UNKNOWN;
	}
	const { reason, status } = outcome.result;
	if (status === 'confirmed') return CONFIRMED;
	if (status !== 'refused' || reason === null) return UNKNOWN;
	// The text the Agent's input box holds comes only with the refusal it caused.
	const { draftText } = outcome;
	return draftText === undefined ? refused(reason) : { draftText, kind: 'refused', reason };
}
