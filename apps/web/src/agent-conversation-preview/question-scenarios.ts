import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type {
	ConversationAskedQuestions,
	ConversationQuestion,
	ConversationTurn,
	PendingQuestions,
} from '../agent-conversation-model';
import type { ConversationSnapshot } from '../agent-conversation-view';
import type { PreviewScenario } from './preview-scenario';
import {
	answeringActions,
	bySource,
	questionOption,
	questionsRequest,
	scenarioQuestion,
	scenarioRemark,
	settled,
} from './request-scenario-kit';
import {
	scenarioActivity,
	scenarioAnswer,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

/** The way out Claude Code offers instead of an answer. */
const CHAT_INSTEAD = 'Chat about this';

const STORAGE = scenarioQuestion({
	allowsNote: true,
	allowsOther: true,
	header: 'Storage',
	id: 'storage',
	options: [
		questionOption(
			'local',
			'Browser storage',
			'Kept on this device only; gone when the person clears the site’s data.',
		),
		questionOption(
			'account',
			'Their account',
			'Follows the person to every device once signed in.',
			{
				recommended: true,
			},
		),
		questionOption('both', 'Both', 'On the device first, synced to the account after sign-in.'),
	],
	title: 'Where should saved carts be kept?',
});

const RUNNER = scenarioQuestion({
	allowsNote: true,
	allowsOther: true,
	header: 'Test runner',
	id: 'runner',
	options: [
		questionOption('vitest', 'Vitest', 'Fast, and the project’s other packages use it already.', {
			recommended: true,
		}),
		questionOption('jest', 'Jest', 'What the old checkout used; needs its own transform setup.'),
		questionOption('node', 'Node’s test runner', 'No dependency, but no watch mode with coverage.'),
	],
	title: 'Which test runner should the checkout tests use?',
});

const BROWSERS = scenarioQuestion({
	allowsNote: true,
	header: 'Browsers',
	id: 'browsers',
	multiple: true,
	options: [
		questionOption('chromium', 'Chromium', 'Chrome and Edge.'),
		questionOption('firefox', 'Firefox', null),
		questionOption('webkit', 'WebKit', 'Safari on macOS.'),
		questionOption('mobile', 'Mobile Safari', 'iPhone viewport, emulated.'),
	],
	title: 'Which browsers should the end-to-end tests cover?',
});

const SUMMARY = scenarioQuestion({
	allowsNote: true,
	header: 'Layout',
	id: 'layout',
	options: [
		questionOption('compact', 'Compact', 'Totals only.', {
			preview: [
				'┌────────────────────────────┐',
				'│ 3 items            €59.97  │',
				'│ Shipping            €4.90  │',
				'│ Total              €64.87  │',
				'└────────────────────────────┘',
			].join('\n'),
		}),
		questionOption('detailed', 'Detailed', 'Every line, then the totals.', {
			preview: [
				'┌────────────────────────────┐',
				'│ Linen shirt  2 ×   €19.99  │',
				'│ Canvas tote  1 ×   €19.99  │',
				'│ ────────────────────────── │',
				'│ Subtotal           €59.97  │',
				'│ Shipping            €4.90  │',
				'│ Total              €64.87  │',
				'└────────────────────────────┘',
			].join('\n'),
		}),
		questionOption('panel', 'Side panel', 'Stays beside the form while it scrolls.', {
			preview: [
				'┌──────────────┬─────────────┐',
				'│ Address      │ Total       │',
				'│ [__________] │ €64.87      │',
				'│ Payment      │ 3 items     │',
				'│ [__________] │ [Pay now]   │',
				'└──────────────┴─────────────┘',
			].join('\n'),
		}),
	],
	title: 'Which layout should the order summary use?',
});

const ROUNDING = scenarioQuestion({
	allowsNote: true,
	allowsOther: true,
	header: 'Rounding',
	id: 'rounding',
	options: [
		questionOption(
			'line',
			'Per line',
			'Round each line, then add them up — what the invoices do today.',
		),
		questionOption('order', 'Per order', 'Add the raw amounts, then round once.'),
		questionOption('bankers', 'Banker’s rounding', 'Round halves to even, per order.'),
	],
	title: [
		'Totals are rounded **per line** today, but the order confirmation rounds **per order**, so the two disagree by a cent in about one order in forty.',
		'',
		'The cases that differ:',
		'',
		'- a coupon that takes a percentage off several lines',
		'- a gift card applied after the coupon',
		'- prices with three decimals from the wholesale feed',
		'',
		'```ts',
		'roundCents(19.995) // 20.00 per line, 19.99 once the order sums it',
		'```',
		'',
		'Which rounding should both use from now on?',
	].join('\n'),
});

/** Nine long options, more than the card shows at once. */
const REFACTOR = scenarioQuestion({
	allowsOther: true,
	header: 'Refactor',
	id: 'refactor',
	options: [
		[
			'totals',
			'Pull the totals out of the cart component',
			'The cart component computes subtotal, discounts, shipping and tax inline in its render; moving them into pure functions lets the checkout and the order confirmation share one implementation and makes the rounding bug testable.',
		],
		[
			'state',
			'Move the cart state into its own store',
			'Three components keep their own copy of the cart and reconcile them through effects; one store with selectors would remove the effects and the flicker when an item is removed.',
		],
		[
			'api',
			'Wrap the cart API in a typed client',
			'Every call site builds its own URL and parses the JSON by hand; a client generated from the OpenAPI file would catch the renamed field that broke saved carts last month.',
		],
		[
			'errors',
			'Give checkout errors one shape',
			'Payment, address and stock errors arrive as strings, objects and status codes; one error type with a reason would let the form show the right message next to the right field.',
		],
		[
			'i18n',
			'Move the checkout copy into the message catalog',
			'About forty strings are still inline in English; the German launch needs them in the catalog, and two of them are concatenated in a way that breaks in other languages.',
		],
		[
			'money',
			'Store money as integer cents',
			'Amounts are floats end to end; integer cents would make every total exact and remove the need for most of the rounding calls.',
		],
		[
			'tests',
			'Replace the snapshot tests',
			'The checkout has 60 snapshot tests that fail on every style change and that nobody reads; a dozen tests of behavior would cover more.',
		],
		[
			'routes',
			'Split the checkout route into steps',
			'One route renders address, shipping and payment by a step index in state, which breaks the back button; a route per step fixes it.',
		],
		[
			'flags',
			'Remove the dead feature flags',
			'Seven flags have been on for every user since spring; removing them deletes about 900 lines and two code paths nobody tests.',
		],
	].map(([id, label, description]) => questionOption(id ?? '', label ?? '', description ?? null)),
	title: 'Which of these refactors should I start with?',
});

const LOCKFILE = scenarioQuestion({
	allowsNote: true,
	allowsOther: true,
	header: 'Lockfile',
	id: 'lockfile',
	options: [
		questionOption(
			'regenerate',
			'Regenerate it',
			'Takes every dependency to its newest allowed version.',
		),
		questionOption('keep', 'Keep it', 'Upgrades only the package you named.'),
	],
	title: 'Should I regenerate the lockfile before upgrading the payment SDK?',
});

const NO_HEADERS: readonly ConversationQuestion[] = [
	scenarioQuestion({
		allowsOther: true,
		id: 'coupon-place',
		options: [
			questionOption('above', 'Above the totals'),
			questionOption('below', 'Below the totals'),
		],
		title: 'Should the coupon field sit above or below the totals?',
	}),
	scenarioQuestion({
		allowsOther: true,
		id: 'payment-methods',
		multiple: true,
		options: [
			questionOption('card', 'Card'),
			questionOption('sepa', 'SEPA direct debit'),
			questionOption('paypal', 'PayPal'),
			questionOption('invoice', 'Invoice'),
		],
		title: 'Which payment methods should show on the first screen?',
	}),
	scenarioQuestion({
		allowsOther: true,
		id: 'coupon-collapsed',
		options: [questionOption('yes', 'Yes'), questionOption('no', 'No')],
		title: 'Should the coupon field start collapsed?',
	}),
];

const ASYNC_NAMING = scenarioQuestion({
	allowsNote: true,
	allowsOther: true,
	header: 'Naming',
	id: 'naming',
	options: [
		questionOption('totals', 'cartTotals', 'Matches the other selectors.'),
		questionOption('summary', 'orderSummary', 'What the design calls it.'),
	],
	title: 'What should the new selector be called?',
});

const ASYNC_COPY = scenarioQuestion({
	allowsNote: false,
	id: 'empty-copy',
	title: 'What should the empty cart say? I’ll use “Your cart is empty” until you tell me.',
});

/** A turn the person interrupted 35 seconds in. */
function interrupted(turn: ConversationTurn): ConversationTurn {
	return { ...turn, durationMs: 35_000, ending: 'interrupted' };
}

/** The timeline's line for questions the Agent asked without stopping. */
function askedItem(
	id: string,
	time: number,
	questions: readonly ConversationQuestion[],
): ConversationAskedQuestions {
	return { id, kind: 'asked', questions, time };
}

/** A made-up conversation of one turn with `pending` asked, the Agent waiting where it waits for one. */
function askingSnapshot(
	id: string,
	startedAt: number,
	prompt: string,
	items: Parameters<typeof scenarioTurn>[3],
	pending: readonly PendingQuestions[],
	durationMs: number | null = null,
): ConversationSnapshot {
	const waits = pending.some((request) => request.blocking);
	let state: 'idle' | 'waiting' | 'working' = 'working';
	if (durationMs !== null) state = 'idle';
	else if (waits) state = 'waiting';
	return scenarioSnapshot(
		scenarioConversation(id, [scenarioTurn('turn-1', startedAt, prompt, items, durationMs)]),
		scenarioActivity(state, durationMs === null ? startedAt : null),
		{ pending },
	);
}

/** Scenarios of questions the Agent asks: ones it waits for, and ones it asks on its way. */
export const questionScenarios: readonly PreviewScenario[] = [
	{
		area: 'question',
		id: 'question-single',
		start: (stage) => {
			const startedAt = stage.now() - 35_000;
			return {
				actions: answeringActions(stage),
				snapshot: askingSnapshot(
					'question-single',
					startedAt,
					'Let people save their cart for later.',
					[scenarioRemark('remark-1', startedAt + 6000, 'Before I build it, one thing to decide.')],
					[
						questionsRequest(
							'question-single',
							{ dismiss: CHAT_INSTEAD, questions: [STORAGE] },
							{ createdAt: stage.now(), cursor: 'local' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestQuestionSingle,
	},
	{
		area: 'question',
		id: 'question-four',
		start: (stage) => {
			const startedAt = stage.now() - 60_000;
			return {
				actions: answeringActions(stage),
				snapshot: askingSnapshot(
					'question-four',
					startedAt,
					'Set up tests for the new checkout and fix the totals.',
					[scenarioRemark('remark-1', startedAt + 9000, 'A few choices before I start.')],
					[
						questionsRequest(
							'question-four',
							{ dismiss: CHAT_INSTEAD, questions: [RUNNER, BROWSERS, SUMMARY, ROUNDING] },
							{ createdAt: stage.now() },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestQuestionFour,
	},
	{
		area: 'question',
		id: 'question-no-headers',
		start: (stage) => {
			const startedAt = stage.now() - 45_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'question-no-headers',
						startedAt,
						'Redesign the coupon field.',
						[],
						[
							questionsRequest(
								'question-no-headers',
								{ allowsPartial: true, dismiss: 'Skip', questions: NO_HEADERS },
								{ createdAt: stage.now() },
							),
						],
					),
					'antigravity',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestQuestionNoHeaders,
	},
	{
		area: 'question',
		id: 'question-long-options',
		start: (stage) => {
			const startedAt = stage.now() - 80_000;
			return {
				actions: answeringActions(stage),
				snapshot: askingSnapshot(
					'question-long-options',
					startedAt,
					'The checkout code is hard to change. Where should we start?',
					[
						scenarioRemark(
							'remark-1',
							startedAt + 30_000,
							'I read through the checkout; here is what I would change.',
						),
					],
					[
						questionsRequest(
							'question-long-options',
							{ dismiss: CHAT_INSTEAD, questions: [REFACTOR] },
							{ createdAt: stage.now() },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestQuestionLongOptions,
	},
	{
		area: 'question',
		id: 'question-countdown',
		start: (stage) => {
			const startedAt = stage.now() - 20_000;
			const request = questionsRequest(
				'question-countdown',
				{ questions: [LOCKFILE] },
				{ createdAt: stage.now(), expiresAt: stage.now() + 60_000 },
			);
			// Codex decides by itself once its minute is up.
			stage.after(60_000, () =>
				stage.update((current) =>
					current.pending.some(({ id }) => id === request.id)
						? settled(current, request, null, 'timed-out', stage.now())
						: current,
				),
			);
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'question-countdown',
						startedAt,
						'Upgrade the payment SDK.',
						[],
						[request],
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestQuestionCountdown,
	},
	{
		area: 'question',
		id: 'question-interrupted',
		start: (stage) => {
			const startedAt = stage.now() - 15_000;
			const request = questionsRequest(
				'question-interrupted',
				{ dismiss: CHAT_INSTEAD, questions: [STORAGE] },
				{ createdAt: stage.now(), cursor: 'local' },
			);
			// The turn is interrupted twenty seconds in: the question goes void, and what the person
			// typed into it goes to the input box.
			stage.after(20_000, () =>
				stage.update((current) => {
					if (!current.pending.some(({ id }) => id === request.id)) return current;
					const ended = settled(current, request, null, 'void', stage.now());
					return {
						...ended,
						activity: scenarioActivity('idle', null),
						conversation: {
							...ended.conversation,
							entries: ended.conversation.entries.map((entry) =>
								entry.kind === 'turn' ? interrupted(entry) : entry,
							),
						},
					};
				}),
			);
			return {
				actions: answeringActions(stage),
				snapshot: askingSnapshot(
					'question-interrupted',
					startedAt,
					'Let people save their cart for later.',
					[],
					[request],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestQuestionInterrupted,
	},
	{
		area: 'async-question',
		id: 'async-options',
		start: (stage) => {
			const startedAt = stage.now() - 50_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'async-options',
						startedAt,
						'Add a selector for the order summary and use it everywhere.',
						[
							askedItem('asked-naming', startedAt + 8000, [ASYNC_NAMING]),
							scenarioRemark('remark-1', startedAt + 9000, 'Going on with `cartTotals` for now.'),
						],
						[
							questionsRequest(
								'async-naming',
								{ questions: [ASYNC_NAMING] },
								{ blocking: false, createdAt: startedAt + 8000 },
							),
						],
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestAsyncOptions,
	},
	{
		area: 'async-question',
		id: 'async-input',
		start: (stage) => {
			const startedAt = stage.now() - 40_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'async-input',
						startedAt,
						'Build the empty cart state.',
						[askedItem('asked-copy', startedAt + 5000, [ASYNC_COPY])],
						[
							questionsRequest(
								'async-copy',
								{ questions: [ASYNC_COPY] },
								{ blocking: false, createdAt: startedAt + 5000 },
							),
						],
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestAsyncInput,
	},
	{
		area: 'async-question',
		id: 'async-two',
		start: (stage) => {
			const startedAt = stage.now() - 70_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'async-two',
						startedAt,
						'Build the order summary and its empty state.',
						[
							askedItem('asked-naming', startedAt + 8000, [ASYNC_NAMING]),
							scenarioRemark(
								'remark-1',
								startedAt + 20_000,
								'Summary done; the empty state is next.',
							),
							askedItem('asked-copy', startedAt + 30_000, [ASYNC_COPY]),
						],
						[
							questionsRequest(
								'async-two-naming',
								{ questions: [ASYNC_NAMING] },
								{ blocking: false, createdAt: startedAt + 8000 },
							),
							questionsRequest(
								'async-two-copy',
								{ questions: [ASYNC_COPY] },
								{ blocking: false, createdAt: startedAt + 30_000 },
							),
						],
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestAsyncTwo,
	},
	{
		area: 'async-question',
		id: 'async-after-turn',
		start: (stage) => {
			const startedAt = stage.now() - 400_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'async-after-turn',
						startedAt,
						'Add a selector for the order summary and use it everywhere.',
						[
							askedItem('asked-naming', startedAt + 8000, [ASYNC_NAMING]),
							scenarioAnswer(
								'answer-1',
								startedAt + 300_000,
								'Done: `cartTotals` now feeds the cart, the checkout and the confirmation. Tell me if you want another name and I’ll rename it.',
							),
						],
						[
							questionsRequest(
								'async-late',
								{ questions: [ASYNC_NAMING] },
								{ blocking: false, createdAt: startedAt + 8000 },
							),
						],
						300_000,
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestAsyncAfterTurn,
	},
	{
		area: 'async-question',
		id: 'async-dismiss',
		start: (stage) => {
			const startedAt = stage.now() - 30_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					askingSnapshot(
						'async-dismiss',
						startedAt,
						'Build the empty cart state.',
						[askedItem('asked-copy', startedAt + 5000, [ASYNC_COPY])],
						[
							questionsRequest(
								'async-dismiss',
								{ questions: [ASYNC_COPY] },
								{ blocking: false, createdAt: startedAt + 5000 },
							),
						],
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestAsyncDismiss,
	},
];
