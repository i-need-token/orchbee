import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type { ConversationSideQuestion } from '../agent-conversation-model';
import { sideQuestionIn } from '../agent-conversation-policy';
import type { ConversationActions, ConversationSnapshot } from '../agent-conversation-view';
import { scenarioDraft, scenarioSend } from './composer-scenario-agent';
import { CAPABLE, cartConversation, claudeControls } from './composer-scenario-data';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import { DONE, scenarioActivity, scenarioSnapshot } from './scenario-builders';

/** How long the made-up Agent takes to answer a question on the side, and to take a cancel. */
const ANSWER_MS = 2_500;
const CANCEL_MS = 400;
const MINUTE = 60_000;

const ROUNDING_ANSWER = [
	'Half away from zero by default, so `0.125` shows as `0.13`. Two other modes suit money:',
	'',
	"- `roundingMode: 'halfEven'` rounds half to the even digit, as banks do;",
	"- `roundingMode: 'trunc'` drops the digits past the cents.",
	'',
	'`cart/totals.ts` rounds the cents itself before it formats them.',
].join('\n');

const LATER_ANSWER =
	'Not that I can see: nothing under `cart/` sets a cache header, so each visit loads it afresh.';

function asked(
	id: string,
	question: string,
	time: number,
	after: string,
	state: Pick<ConversationSideQuestion, 'answer' | 'answerOnScreen' | 'canCancel' | 'state'>,
): ConversationSideQuestion {
	return { after, id, question, time, ...state };
}

/** `snapshot` with the side question `id` changed by `change`. */
function withQuestion(
	snapshot: ConversationSnapshot,
	id: string,
	change: (question: ConversationSideQuestion) => ConversationSideQuestion,
): ConversationSnapshot {
	const questions = snapshot.sideQuestions ?? [];
	return {
		...snapshot,
		sideQuestions: questions.map((question) => (question.id === id ? change(question) : question)),
	};
}

/**
 * Sends as `send` does, but for a question asked on the side, which shows on its own after the last
 * entry and gets its answer once a moment has passed, unless the person cancels it first.
 */
function sendAside(
	stage: ScenarioStage,
	send: ConversationActions['send'],
): ConversationActions['send'] {
	return (message) => {
		const question = sideQuestionIn(message.text);
		if (question === null) return send(message);
		const id = message.localId;
		stage.update((snapshot) => {
			const after = snapshot.conversation.entries.at(-1)?.id ?? null;
			const added: ConversationSideQuestion = {
				after,
				answer: null,
				answerOnScreen: false,
				canCancel: true,
				id,
				question,
				state: 'answering',
				time: stage.now(),
			};
			// The Agent answers one at a time: the one it still answered goes without an answer.
			const earlier = (snapshot.sideQuestions ?? []).map(
				(shown): ConversationSideQuestion =>
					shown.state === 'answering' ? { ...shown, canCancel: false, state: 'unanswered' } : shown,
			);
			return { ...snapshot, sideQuestions: [...earlier, added] };
		});
		stage.after(ANSWER_MS, () =>
			stage.update((snapshot) =>
				withQuestion(snapshot, id, (shown) =>
					shown.state === 'answering'
						? { ...shown, answer: LATER_ANSWER, canCancel: false, state: 'answered' }
						: shown,
				),
			),
		);
		return Promise.resolve(DONE);
	};
}

/**
 * Questions the person asked the made-up Agent on the side, after the turns they were asked in: one
 * answered in Markdown, one whose answer only the Agent's screen shows, one that got no answer, and
 * one still being answered, which the person can cancel. A `/btw` sent from the input box asks
 * another, which the Agent answers once a moment has passed.
 */
export const sideQuestionScenario: PreviewScenario = {
	area: 'conversation',
	id: 'conversation-side-questions',
	start: (stage) => {
		const now = stage.now();
		const conversation = cartConversation('conversation-side-questions', stage, {
			source: 'antigravity',
		});
		const sideQuestions: readonly ConversationSideQuestion[] = [
			asked(
				'side-rounding',
				'Which rounding does Intl.NumberFormat use for currency?',
				now - 21 * MINUTE,
				'turn-1',
				{ answer: ROUNDING_ANSWER, answerOnScreen: false, canCancel: false, state: 'answered' },
			),
			asked(
				'side-duration',
				'How long did the whole test suite take?',
				now - 7 * MINUTE,
				'turn-2',
				{ answer: null, answerOnScreen: true, canCancel: false, state: 'answered' },
			),
			asked('side-staging', 'Is staging still on the old build?', now - 5 * MINUTE, 'turn-2', {
				answer: null,
				answerOnScreen: false,
				canCancel: false,
				state: 'unanswered',
			}),
			asked('side-to-fixed', 'Does toFixed round 2.675 the same way?', now - 10_000, 'turn-2', {
				answer: null,
				answerOnScreen: false,
				canCancel: true,
				state: 'answering',
			}),
		];
		return {
			actions: {
				...scenarioDraft(''),
				cancelSideQuestion: (questionId) =>
					stage.reply(CANCEL_MS, DONE).then((result) => {
						stage.update((snapshot) =>
							withQuestion(snapshot, questionId, (shown) => ({
								...shown,
								canCancel: false,
								state: 'unanswered',
							})),
						);
						return result;
					}),
				send: sendAside(stage, scenarioSend(stage, { kind: 'taken' })),
			},
			snapshot: scenarioSnapshot(conversation, scenarioActivity('idle', null), {
				autoAllow: 'off',
				capabilities: { ...CAPABLE, sideQuestions: true },
				controls: claudeControls(),
				sideQuestions,
			}),
		};
	},
	title: agentConversationPreviewMessages.scenarioConversationSideQuestions,
};
