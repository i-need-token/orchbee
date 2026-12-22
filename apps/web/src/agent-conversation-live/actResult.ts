import type { LiveActResult } from './agent-conversation-live-contract';
import type { LiveInterfaceOutcome } from './live-interface-contract';

/**
 * What became of something Orchbee did on the Agent's screen for the person, where keys whose effect
 * never showed count as ones without any.
 */
export function actResult(outcome: LiveInterfaceOutcome): LiveActResult {
	if (outcome.kind === 'refused') return outcome;
	return outcome.kind === 'confirmed' ? { kind: 'done' } : { kind: 'refused', reason: 'no-effect' };
}
