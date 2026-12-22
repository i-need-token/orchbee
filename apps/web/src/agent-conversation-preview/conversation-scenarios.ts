import { agentConversationPreviewMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { AgentConversation, ConversationActivity } from '../agent-conversation-model';
import { scenarioDraft, scenarioSend } from './composer-scenario-agent';
import { CAPABLE, cartConversation, claudeControls } from './composer-scenario-data';
import { errorScenarios } from './error-scenarios';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import { commandStep, scenarioRemark, scenarioStep } from './request-scenario-kit';
import { sideQuestionScenario } from './side-question-scenario';
import { stepsScenario } from './steps-scenario';
import {
	scenarioActivity,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

const messages = agentConversationPreviewMessages;

/** How the made-up Agent stands, and the conversation it has had. */
interface ConversationSetup {
	readonly conversation: AgentConversation;
	readonly activity: ConversationActivity;
}

function scenario(
	id: string,
	title: MessageDescriptor,
	setup: (stage: ScenarioStage) => ConversationSetup,
): PreviewScenario {
	return {
		area: 'conversation',
		id,
		start: (stage) => {
			const { activity, conversation } = setup(stage);
			return {
				actions: {
					...scenarioDraft(''),
					send: scenarioSend(stage, { kind: 'taken' }),
				},
				snapshot: scenarioSnapshot(conversation, activity, {
					autoAllow: 'off',
					capabilities: CAPABLE,
					controls: claudeControls(),
				}),
			};
		},
		title,
	};
}

/**
 * The made-up conversation about a storefront's cart, with a third turn under way: the Agent read a
 * file, said what it would do, and started the tests, which it has not heard back from.
 */
function cutShortConversation(id: string, stage: ScenarioStage): AgentConversation {
	const conversation = cartConversation(id, stage);
	const startedAt = stage.now() - 4 * 60_000;
	const turn = scenarioTurn(
		'turn-3',
		startedAt,
		'Run the whole test suite once more.',
		[
			scenarioStep({
				action: 'read',
				durationMs: 300,
				id: 'turn-3:read',
				status: 'succeeded',
				subject: '/home/dev/projects/storefront/package.json',
				time: startedAt + 5000,
				toolName: 'Read',
			}),
			scenarioRemark('turn-3:remark', startedAt + 9000, 'Running every suite, not only the cart.'),
			commandStep('turn-3:test', startedAt + 12_000, 'npm test', 'running'),
		],
		null,
	);
	return { ...conversation, entries: [...conversation.entries, turn] };
}

/**
 * Scenarios of the conversation as a whole: one with nothing in it yet, one whose Agent Orchbee lost
 * touch with or cannot tell the state of in the middle of a turn, one that opened a pull request,
 * one whose turn plays step by step, those whose model's service fails, and one with questions asked
 * on the side.
 */
export const conversationScenarios: readonly PreviewScenario[] = [
	scenario('conversation-new', messages.scenarioConversationNew, () => ({
		activity: scenarioActivity('idle', null),
		conversation: scenarioConversation('conversation-new', []),
	})),
	scenario('conversation-disconnected', messages.scenarioConversationDisconnected, (stage) => ({
		activity: scenarioActivity('disconnected', stage.now() - 4 * 60_000),
		conversation: cutShortConversation('conversation-disconnected', stage),
	})),
	scenario('conversation-unknown', messages.scenarioConversationUnknown, (stage) => ({
		activity: scenarioActivity('unknown', stage.now() - 4 * 60_000),
		conversation: cutShortConversation('conversation-unknown', stage),
	})),
	scenario('conversation-pull-request', messages.scenarioConversationPullRequest, (stage) => ({
		activity: scenarioActivity('idle', null),
		conversation: {
			...cartConversation('conversation-pull-request', stage),
			pullRequest: { number: 128, url: 'https://github.com/example/storefront/pull/128' },
		},
	})),
	stepsScenario,
	...errorScenarios,
	sideQuestionScenario,
];
