import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type {
	LiveInterfaceIntent,
	LiveInterfaceRefusal,
	LiveInterfaceReply,
} from '../../agent-conversation-live';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { findServerPresentation } from './server-presentation-lookup';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/** The Server waits a few seconds at most for each key of an intent to show on the Agent's screen. */
const REPLY_MILLISECONDS = 30_000;
/** How long it takes at most for the intents that take longer than that. */
const LONGER_REPLIES: ReadonlyMap<LiveInterfaceIntent['kind'], number> = new Map([
	// The Agent goes back through the person's messages, one after another.
	['go-back', 120_000],
	// The shell comes to wait for a line, and then the Agent starts in it.
	['reopen', 45_000],
]);
/** The most text one intent types, in UTF-8 bytes, which bounds the texts it names together, too. */
const TEXT_BYTES = 128 * 1024;
/** The most text the field of a page takes, in UTF-8 bytes. */
const FIELD_BYTES = 4096;
/** The most texts one intent names that this window holds itself. */
const KNOWN_TEXTS = 16;

const UNKNOWN: LiveInterfaceReply = { displaced: [], outcome: { kind: 'unknown' } };

function refused(
	reason: LiveInterfaceRefusal,
	displaced: readonly string[] = [],
): LiveInterfaceReply {
	return { displaced, outcome: { kind: 'refused', reason } };
}

function encodedLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

/** Why the Server would not type the text, as its protocol checks it; null where it would. */
function untypable(text: string, bytes: number): LiveInterfaceRefusal | null {
	if (!/[^\p{White_Space}]/u.test(text)) return 'unsendable';
	// A tab and a line break are the only control characters it types.
	if (/[\p{Cc}\uD800-\uDFFF]/u.test(text.replace(/[\t\n]/gu, ''))) return 'unsendable';
	return encodedLength(text) > bytes ? 'too-long' : null;
}

/**
 * Why the Server would not take the intent for the text in it; null where it would. The rest of an
 * intent names only what the Session read of the screen, which it takes back as it gave it.
 */
function untaken(intent: LiveInterfaceIntent): LiveInterfaceRefusal | null {
	switch (intent.kind) {
		case 'draft':
		case 'send':
		case 'write-in':
			return untypable(intent.text, TEXT_BYTES);
		case 'command': {
			const { arguments: given, name } = intent;
			return given === null ? null : untypable(`/${name} ${given}`, TEXT_BYTES);
		}
		case 'fill-field':
			if (intent.text === '') return null;
			return /[\t\n]/u.test(intent.text) ? 'unsendable' : untypable(intent.text, FIELD_BYTES);
		case 'go-back':
			return untypable(intent.message, TEXT_BYTES);
		case 'stop-task':
			return untypable(intent.command, TEXT_BYTES);
		default:
			return null;
	}
}

/** The texts of `known` one request can name: the first ones, within the Server's bounds. */
function namable(known: readonly string[]): readonly string[] {
	const named: string[] = [];
	let left = TEXT_BYTES;
	for (const text of known) {
		if (named.length === KNOWN_TEXTS) break;
		const bytes = encodedLength(text);
		if (bytes > left || untypable(text, TEXT_BYTES) !== null) continue;
		left -= bytes;
		named.push(text);
	}
	return named;
}

/**
 * Asks the Server to carry out one intent of the person on the screen of the Agent in a Presentation's
 * terminal, while that terminal is still the one they saw. `known` are texts this window holds that
 * the Agent's input box or queue may hold too. Only a Session whose handshake lists
 * `agent-interface-actions` takes it. An answer lost on the way leaves the outcome unknown, and
 * nothing asks again.
 */
export async function actOnServerAgentInterface(
	session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>,
	presentationId: TerminalPresentationId,
	intent: LiveInterfaceIntent,
	known: readonly string[],
): Promise<LiveInterfaceReply> {
	const reasonLeft = untaken(intent);
	if (reasonLeft !== null) return refused(reasonLeft);
	const expectedBinding = findServerPresentation(session.snapshot, presentationId)?.binding ?? null;
	if (expectedBinding === null) return refused('terminal-changed');
	const requestId = createWorkbenchRequestId();
	let answer: Awaited<ReturnType<ServerWorkbenchSession['ask']>>;
	try {
		answer = await session.ask(
			{
				action: {
					expectedBinding,
					intent,
					kind: 'interface-act',
					knownTexts: namable(known),
					presentationId,
				},
				kind: 'workbench.panel-agent',
				protocolVersion: WORKBENCH_PROTOCOL_VERSION,
				requestId,
				sessionId: session.snapshot.sessionId,
			},
			LONGER_REPLIES.get(intent.kind) ?? REPLY_MILLISECONDS,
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
	const {
		answer: printed,
		displacedTexts: displaced,
		result: { reason, status },
	} = outcome;
	if (status === 'confirmed') return { displaced, outcome: { answer: printed, kind: 'confirmed' } };
	return status === 'refused' && reason !== null
		? refused(reason, displaced)
		: { ...UNKNOWN, displaced };
}
