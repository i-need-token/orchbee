import type { LiveAnswerResult } from './agent-conversation-live-contract';
import { answerResult } from './answerResult';
import type { LiveInterfaceOutcome } from './live-interface-contract';

/**
 * What became of closing a screen nothing here can read, for which one key goes: where what shows
 * then does not read either, nothing tells that the key did anything.
 */
export function closeUnreadResult(outcome: LiveInterfaceOutcome): LiveAnswerResult {
	const stands =
		outcome.kind === 'refused' &&
		(outcome.reason === 'unknown-screen' || outcome.reason === 'no-effect');
	return stands ? { kind: 'unconfirmed' } : answerResult(outcome);
}
