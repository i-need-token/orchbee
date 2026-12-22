import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type { ConversationError, ConversationErrorCause } from '../agent-conversation-model';
import { scenarioDraft, scenarioSend, scenarioStop } from './composer-scenario-agent';
import { CAPABLE, cartConversation } from './composer-scenario-data';
import type { PreviewScenario } from './preview-scenario';
import { commandStep, scenarioRemark } from './request-scenario-kit';
import {
	scenarioActivity,
	scenarioAnswer,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

const messages = agentConversationPreviewMessages;
const SECOND = 1_000;
const MINUTE = 60 * SECOND;

const OVERLOADED = 'The model is overloaded. Please try again later. (503 UNAVAILABLE)';
const REFUSED_CONNECTION =
	'doRequest: error sending request: Post "https://models.example.com/v1/generate": dial tcp 203.0.113.7:443: connectex: No connection could be made because the target machine actively refused it.';
const QUOTA =
	'You have exhausted your capacity on this model. Your quota will reset after 3h12m5s. (429 RESOURCE_EXHAUSTED)';

/** `count` tries at one request that failed for `cause`, in the error's `words`, from `time` on. */
function tries(
	id: string,
	time: number,
	count: number,
	cause: ConversationErrorCause,
	words: string,
	resetsAt: number | null = null,
): readonly ConversationError[] {
	return Array.from({ length: count }, (_, index) => ({
		cause,
		id: `${id}:${String(index + 1)}`,
		kind: 'error',
		resetsAt,
		text: { kind: 'inline', text: words },
		time: time + index * 4 * SECOND,
	}));
}

/** A turn under way whose Agent waits to ask its model again, after its request failed twice. */
const retrying: PreviewScenario = {
	area: 'conversation',
	id: 'conversation-retrying',
	start: (stage) => {
		const startedAt = stage.now() - MINUTE;
		const conversation = cartConversation('conversation-retrying', stage, {
			source: 'antigravity',
		});
		const turn = scenarioTurn(
			'turn-3',
			startedAt,
			'Run the whole test suite once more.',
			[
				...tries('turn-3:first', startedAt, 1, 'server', OVERLOADED),
				scenarioRemark('turn-3:remark', startedAt + 9 * SECOND, 'Running every suite.'),
				commandStep('turn-3:test', startedAt + 12 * SECOND, 'npm test', 'succeeded'),
				...tries('turn-3:second', startedAt + 40 * SECOND, 2, 'server', OVERLOADED),
			],
			null,
		);
		return {
			actions: {
				...scenarioDraft(''),
				send: scenarioSend(stage, { kind: 'taken' }),
				stop: scenarioStop(stage, true),
			},
			snapshot: scenarioSnapshot(
				{ ...conversation, entries: [...conversation.entries, turn] },
				{
					...scenarioActivity('working', startedAt),
					retry: { at: stage.now() + 27 * SECOND, attempt: 3, attempts: 9 },
				},
				{ capabilities: CAPABLE },
			),
		};
	},
	title: messages.scenarioConversationRetrying,
};

/**
 * Turns that errors ran into: one the Agent recovered in, one the person stopped while it tried
 * again, one that found no way to the service, one partway through its work, and the last, for which
 * the quota is used up.
 */
const errors: PreviewScenario = {
	area: 'conversation',
	id: 'conversation-errors',
	start: (stage) => {
		const start = stage.now() - 30 * MINUTE;
		const conversation = cartConversation('conversation-errors', stage, { source: 'antigravity' });
		const recovered = scenarioTurn(
			'recovered',
			start,
			'Which suites are slow?',
			[
				...tries('recovered', start, 3, 'server', OVERLOADED),
				scenarioAnswer('recovered:answer', start + MINUTE, 'Only `checkout`, at 40 seconds.'),
			],
			MINUTE,
		);
		const stopped = scenarioTurn(
			'stopped',
			start + 5 * MINUTE,
			'Split it in two.',
			tries('stopped', start + 5 * MINUTE, 4, 'network', REFUSED_CONNECTION),
			16 * SECOND,
		);
		const partway = scenarioTurn(
			'partway',
			start + 10 * MINUTE,
			'Split it in two now.',
			[
				scenarioRemark('partway:remark', start + 10 * MINUTE, 'Looking at what the suite covers.'),
				commandStep('partway:list', start + 10 * MINUTE, 'npx vitest list checkout', 'succeeded'),
				...tries('partway', start + 11 * MINUTE, 9, 'server', OVERLOADED),
			],
			3 * MINUTE,
		);
		const last = scenarioTurn(
			'last',
			start + 20 * MINUTE,
			'Go on with the split.',
			tries('last', start + 20 * MINUTE, 1, 'usage-limit', QUOTA, stage.now() + 3 * 60 * MINUTE),
			SECOND,
		);
		return {
			actions: { ...scenarioDraft(''), send: scenarioSend(stage, { kind: 'taken' }) },
			snapshot: scenarioSnapshot(
				{
					...conversation,
					entries: [
						...conversation.entries,
						recovered,
						{ ...stopped, ending: 'interrupted' },
						{ ...partway, ending: 'failed' },
						{ ...last, ending: 'failed' },
					],
				},
				scenarioActivity('idle', null),
				{ capabilities: CAPABLE },
			),
		};
	},
	title: messages.scenarioConversationErrors,
};

/** Scenarios of a model's service that fails: the Agent trying again, and what came of it. */
export const errorScenarios: readonly PreviewScenario[] = [retrying, errors];
