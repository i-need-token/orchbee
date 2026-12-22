import type { LiveAnswerResult } from './agent-conversation-live-contract';
import type { LiveInterfaceOutcome } from './live-interface-contract';

/** What became of something the person did on the Agent's screen, by what that screen showed of it. */
export function answerResult(outcome: LiveInterfaceOutcome): LiveAnswerResult {
	switch (outcome.kind) {
		case 'confirmed':
			return { kind: 'done' };
		case 'refused':
			return outcome;
		case 'unknown':
			return { kind: 'unconfirmed' };
	}
}
