import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type { PendingApproval } from '../agent-conversation-model';
import type { PreviewScenario } from './preview-scenario';
import {
	DONE,
	scenarioActivity,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

/** How long the made-up Agent takes to confirm an answer. */
const CONFIRM_MS = 600;

/** Scenarios of what the Agent asks of the person: approvals, questions, plans to review and plan progress. */
export const requestScenarios: readonly PreviewScenario[] = [
	{
		area: 'approval',
		id: 'approval-command',
		start: (stage) => {
			const startedAt = stage.now() - 40_000;
			const request: PendingApproval = {
				approval: {
					changes: [],
					command: 'npm test -- --run src/checkout',
					destination: null,
					editable: false,
					options: [
						{
							danger: false,
							id: 'once',
							kind: 'allow-once',
							original: 'Yes',
							scope: null,
							writesAgentConfig: false,
						},
						{
							danger: false,
							id: 'always',
							kind: 'allow-always',
							original: 'Yes, and don’t ask again for: npm test',
							scope: 'npm test',
							writesAgentConfig: true,
						},
						{
							danger: false,
							id: 'reject',
							kind: 'reject',
							original: 'No',
							scope: null,
							writesAgentConfig: false,
						},
						{
							danger: false,
							id: 'feedback',
							kind: 'reject-with-feedback',
							original: 'No, and tell Claude what to do differently',
							scope: null,
							writesAgentConfig: false,
						},
					],
					path: null,
					prompt: null,
					sandboxNote: null,
					subject: 'command',
					tool: null,
					workingDirectory: null,
				},
				blocking: true,
				createdAt: stage.now(),
				cursor: 'once',
				expiresAt: null,
				id: 'approval-1',
				kind: 'approval',
				origin: { kind: 'main' },
				resolution: null,
				state: 'open',
			};
			return {
				actions: {
					answer: async (answer) => {
						stage.update((snapshot) => ({
							...snapshot,
							pending: snapshot.pending.map((pending) =>
								pending.id === answer.requestId ? { ...pending, state: 'submitting' } : pending,
							),
						}));
						const result = await stage.reply(CONFIRM_MS, DONE);
						stage.update((snapshot) => ({
							...snapshot,
							activity: scenarioActivity('working', startedAt),
							pending: snapshot.pending.filter(({ id }) => id !== answer.requestId),
						}));
						return result;
					},
				},
				snapshot: scenarioSnapshot(
					scenarioConversation('approval-command', [
						scenarioTurn(
							'turn-1',
							startedAt,
							'Run the checkout tests and fix what fails.',
							[],
							null,
						),
					]),
					scenarioActivity('waiting', startedAt),
					{ pending: [request] },
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestCommand,
	},
];
