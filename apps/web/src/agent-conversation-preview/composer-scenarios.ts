import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type { QueuedMessage } from '../agent-conversation-model';
import type { PreviewScenario } from './preview-scenario';
import {
	DONE,
	scenarioActivity,
	scenarioAnswer,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

/** How long the made-up Agent takes to confirm what the person does. */
const CONFIRM_MS = 600;

function queued(id: string, text: string): QueuedMessage {
	return {
		attachments: [],
		canEdit: true,
		canRemove: true,
		canSendNow: true,
		delivery: 'after-turn',
		id,
		text,
	};
}

/**
 * Scenarios of the input box and what goes with it: sending and stopping, the queue, the Agent's
 * model, effort and modes, its context and usage, and its background tasks.
 */
export const composerScenarios: readonly PreviewScenario[] = [
	{
		area: 'composer',
		id: 'composer-queued',
		start: (stage) => {
			const startedAt = stage.now() - 95_000;
			const remove = async (messageId: string) => {
				const result = await stage.reply(CONFIRM_MS, DONE);
				stage.update((snapshot) => ({
					...snapshot,
					queue: snapshot.queue.filter(({ id }) => id !== messageId),
				}));
				return result;
			};
			return {
				actions: {
					editQueued: remove,
					removeQueued: remove,
					send: () => stage.reply(CONFIRM_MS, DONE),
					sendQueuedNow: remove,
					stop: () => stage.reply(CONFIRM_MS, DONE),
				},
				snapshot: scenarioSnapshot(
					scenarioConversation('composer-queued', [
						scenarioTurn(
							'turn-1',
							startedAt,
							'Move the cart totals into their own module.',
							[
								scenarioAnswer(
									'turn-1:answer',
									startedAt + 80_000,
									'I moved the totals into `cart/totals.ts` and am updating the callers',
									true,
								),
							],
							null,
						),
					]),
					scenarioActivity('working', startedAt),
					{
						capabilities: {
							answersAfterTurn: false,
							attachesFiles: true,
							attachesImages: true,
							attachmentBytes: null,
							busySendModes: ['after-turn', 'into-turn', 'stop-and-send'],
							commands: true,
							mentions: true,
							messagesSubagents: false,
						},
						queue: [
							queued('queued-1', 'Also rename `sumLines` to `lineTotal`.'),
							queued('queued-2', 'Keep the old export for one release.'),
							queued('queued-3', 'Then run the cart tests.'),
						],
					},
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioComposerQueued,
	},
];
