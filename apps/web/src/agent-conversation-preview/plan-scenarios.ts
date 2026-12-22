import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type {
	ApprovalOption,
	ConversationPlan,
	ConversationPlanEntry,
	ConversationToolStep,
	PlanProgress,
} from '../agent-conversation-model';
import type { PreviewScenario } from './preview-scenario';
import {
	answeringActions,
	bySource,
	planReviewRequest,
	recordOf,
	scenarioOption,
	scenarioRemark,
	scenarioStep,
} from './request-scenario-kit';
import {
	DONE,
	scenarioActivity,
	scenarioAnswer,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

/** The options Claude Code offers for a plan, as its terminal lists them. */
const PLAN_OPTIONS: readonly ApprovalOption[] = [
	scenarioOption('auto', 'allow-always', 'Yes, and auto-accept edits'),
	scenarioOption('manual', 'allow-once', 'Yes, and manually approve edits'),
	scenarioOption('keep', 'reject-with-feedback', 'No, keep planning'),
];

/** What Antigravity CLI takes of a file it wrote for the person to review, without words of its own. */
const FILE_OPTIONS: readonly ApprovalOption[] = [
	scenarioOption('approve', 'allow-once', ''),
	scenarioOption('reject', 'reject-with-feedback', ''),
];

const CENTS_PLAN = [
	'# Store money as integer cents',
	'',
	'## Why',
	'',
	'Totals are floats from the API to the screen, so the cart and the order confirmation disagree by a cent in about one order in forty.',
	'',
	'## Steps',
	'',
	'1. **Model.** Add a `Cents` type and `cents()` / `euros()` conversions in `src/money/`.',
	'2. **API client.** Parse prices into cents at the boundary; reject amounts with more than two decimals.',
	'3. **Cart store.** Keep every amount in cents; selectors return cents.',
	'4. **Totals.** Rewrite `lineTotal`, `subtotal`, `discounts`, `shipping` and `grandTotal` over cents; round once, per order.',
	'5. **Coupons.** Percentage coupons round half to even, per order, as finance asked.',
	'6. **Display.** Format cents with `Intl.NumberFormat` in one place, `formatMoney()`.',
	'7. **Confirmation.** Use the same totals as the cart.',
	'8. **Tests.** Replace the 60 snapshot tests of the checkout with tests of the totals, including the three cases that differ today.',
	'',
	'## Files',
	'',
	'| Area | Files |',
	'| --- | --- |',
	'| Money | `src/money/cents.ts`, `src/money/format.ts` |',
	'| Cart | `src/cart/store.ts`, `src/cart/selectors.ts` |',
	'| Checkout | `src/checkout/totals.ts`, `src/checkout/Summary.tsx` |',
	'| Confirmation | `src/order/Confirmation.tsx` |',
	'',
	'## Risks',
	'',
	'- Saved carts hold floats; they convert on read, and a cart that cannot convert is dropped with a notice.',
	'- The wholesale feed sends three decimals; those prices round at import, which finance has to confirm.',
	'',
	'## How I’ll check it',
	'',
	'- `npm test` passes, with the new totals tests.',
	'- The three orders from the bug report give the same total in the cart and in the confirmation.',
	'- No float arithmetic left under `src/checkout/`: `rg "\\* 100|/ 100" src/checkout` finds nothing.',
].join('\n');

const FIRST_PLAN = [
	'# Move the checkout to the new design',
	'',
	'1. Replace the checkout page with the new one in a single change.',
	'2. Delete the old checkout components.',
	'3. Update the end-to-end tests to the new page.',
].join('\n');

const SECOND_PLAN = [
	'# Move the checkout to the new design, behind a flag',
	'',
	'1. Build the new checkout beside the old one, behind the `new-checkout` flag.',
	'2. Run the payment end-to-end tests against both.',
	'3. Turn the flag on for staff, then for everyone once the payment tests pass.',
	'4. Delete the old checkout and the flag a week after.',
].join('\n');

/** Files Antigravity CLI wrote for the person to review, by their names. */
const PLAN_FILES = {
	'implementation_plan.md': [
		'# Export orders as CSV',
		'',
		'1. Add `exportOrders()` beside the order list’s query.',
		'2. Add the button, which downloads what the list shows now.',
	],
	'release-notes-for-the-order-export-and-the-new-columns.md': [
		'# Order export',
		'',
		'You can now download the orders you see as a CSV file.',
	],
	'rollout.md': [
		'# Rollout',
		'',
		'1. Turn the export on for staff.',
		'2. Turn it on for everyone a week later.',
	],
} as const;

/** `name` as Antigravity CLI wrote it, in its folder for the conversation. */
function planFile(
	name: keyof typeof PLAN_FILES,
	time: number,
	review: ConversationPlan['review'],
): ConversationPlan {
	const path = `/Users/mira/.gemini/antigravity-cli/brain/4b1f/${name}`;
	return planItem(name, time, PLAN_FILES[name].join('\n'), review, path, name);
}

function planItem(
	id: string,
	time: number,
	text: string,
	review: ConversationPlan['review'],
	path: string | null = null,
	name: string | null = null,
): ConversationPlan {
	return {
		asked: review !== null,
		id,
		kind: 'plan',
		name,
		path,
		review,
		text: { kind: 'inline', text },
		time,
	};
}

/** A step that updated the Agent's list of steps, as Codex's `update_plan` records it. */
function planUpdate(
	id: string,
	time: number,
	plan: readonly ConversationPlanEntry[],
): ConversationToolStep {
	return scenarioStep({
		action: 'plan',
		id,
		plan,
		status: 'succeeded',
		subject: null,
		time,
		toolName: 'update_plan',
	});
}

const PROGRESS: PlanProgress = {
	items: [
		{ status: 'completed', text: 'Read how the checkout computes totals' },
		{ status: 'completed', text: 'Add the Cents type and conversions' },
		{ status: 'failed', text: 'Migrate saved carts in place' },
		{ status: 'skipped', text: 'Convert the wholesale feed' },
		{ status: 'in-progress', text: 'Rewrite the totals over cents, rounding once per order' },
	],
};

/** Where Claude Code keeps the plan to review, as a file of its own. */
const CENTS_PLAN_PATH = '/Users/mira/.claude/plans/store-money-as-integer-cents.md';

/** How long the made-up source takes to open a file. */
const OPEN_MS = 300;

/** Scenarios of plans: one to review, one written again after a rejection, and the steps of one under way. */
export const planScenarios: readonly PreviewScenario[] = [
	{
		area: 'plan',
		id: 'plan-review',
		start: (stage) => {
			const startedAt = stage.now() - 150_000;
			return {
				actions: {
					...answeringActions(stage),
					openFile: () => stage.reply(OPEN_MS, DONE),
				},
				snapshot: scenarioSnapshot(
					scenarioConversation('plan-review', [
						scenarioTurn(
							'turn-1',
							startedAt,
							'Plan how to store money as integer cents. Don’t change anything yet.',
							[
								scenarioRemark(
									'remark-1',
									startedAt + 60_000,
									'I read the checkout and the cart; here is the plan.',
								),
								planItem(
									'plan-cents',
									startedAt + 140_000,
									CENTS_PLAN,
									'awaiting',
									CENTS_PLAN_PATH,
								),
							],
							null,
						),
					]),
					scenarioActivity('waiting', startedAt),
					{
						pending: [
							planReviewRequest('plan-review', 'plan-cents', PLAN_OPTIONS, {
								createdAt: stage.now(),
								cursor: 'manual',
							}),
						],
					},
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestPlanReview,
	},
	{
		area: 'plan',
		id: 'plan-rejected',
		start: (stage) => {
			const startedAt = stage.now() - 400_000;
			const rejected = planReviewRequest('plan-first', 'plan-first', PLAN_OPTIONS);
			const rejection = {
				answers: [],
				command: null,
				note: 'Keep the old checkout working until the new one passes the payment tests.',
				optionId: 'keep',
				requestId: rejected.id,
			};
			return {
				actions: answeringActions(stage),
				snapshot: scenarioSnapshot(
					scenarioConversation('plan-rejected', [
						scenarioTurn(
							'turn-1',
							startedAt,
							'Plan the move of the checkout to the new design.',
							[
								planItem('plan-first', startedAt + 90_000, FIRST_PLAN, 'rejected'),
								recordOf(rejected, rejection, 'answered', startedAt + 200_000),
								scenarioRemark(
									'remark-1',
									startedAt + 260_000,
									'Then the old checkout stays until the new one proves itself.',
								),
								planItem('plan-second', startedAt + 380_000, SECOND_PLAN, 'awaiting'),
							],
							null,
						),
					]),
					scenarioActivity('waiting', startedAt),
					{
						pending: [
							planReviewRequest('plan-second-review', 'plan-second', PLAN_OPTIONS, {
								createdAt: stage.now(),
								cursor: 'manual',
							}),
						],
					},
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestPlanRejected,
	},
	{
		area: 'plan',
		id: 'plan-files',
		start: (stage) => {
			const startedAt = stage.now() - 900_000;
			const waiting = [
				'release-notes-for-the-order-export-and-the-new-columns.md',
				'rollout.md',
			] as const;
			const approved = planReviewRequest(
				'plan-approved',
				'implementation_plan.md',
				FILE_OPTIONS,
				{},
				'implementation_plan.md',
			);
			const approval = {
				answers: [],
				command: null,
				note: null,
				optionId: 'approve',
				requestId: approved.id,
			};
			return {
				actions: {
					...answeringActions(stage),
					openFile: () => stage.reply(OPEN_MS, DONE),
				},
				snapshot: bySource(
					scenarioSnapshot(
						scenarioConversation('plan-files', [
							scenarioTurn(
								'turn-1',
								startedAt,
								'Plan how to export orders as CSV.',
								[
									planFile('implementation_plan.md', startedAt + 90_000, 'approved'),
									scenarioAnswer(
										'answer-1',
										startedAt + 95_000,
										'The plan is in implementation_plan.md. I’ll start once you approve it.',
									),
								],
								95_000,
							),
							{
								...scenarioTurn(
									'turn-2',
									startedAt + 300_000,
									'',
									[
										recordOf(approved, approval, 'answered', startedAt + 300_000),
										scenarioStep({
											action: 'edit',
											id: 'edit-1',
											status: 'succeeded',
											subject: 'src/orders/exportOrders.ts',
											time: startedAt + 360_000,
											toolName: 'write_file',
										}),
										...waiting.map((name, index) =>
											planFile(name, startedAt + 500_000 + index, 'awaiting'),
										),
										scenarioAnswer(
											'answer-2',
											startedAt + 510_000,
											'The export works. Please review the release notes and the rollout before I go on.',
										),
									],
									210_000,
								),
								prompt: null,
							},
						]),
						scenarioActivity('idle', startedAt),
						{
							pending: waiting.map((name) =>
								planReviewRequest(
									`review-${name}`,
									name,
									FILE_OPTIONS,
									{ createdAt: stage.now() },
									name,
								),
							),
						},
					),
					'antigravity',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestPlanFiles,
	},
	{
		area: 'plan',
		id: 'plan-progress',
		start: (stage) => {
			const startedAt = stage.now() - 500_000;
			return {
				actions: {},
				snapshot: bySource(
					scenarioSnapshot(
						scenarioConversation('plan-progress', [
							scenarioTurn(
								'turn-1',
								startedAt,
								'Store money as integer cents, as planned.',
								[
									planUpdate('plan-1', startedAt + 20_000, [
										{ status: 'in-progress', text: 'Read how the checkout computes totals' },
										{ status: 'pending', text: 'Add the Cents type and conversions' },
										{ status: 'pending', text: 'Migrate saved carts in place' },
										{ status: 'pending', text: 'Convert the wholesale feed' },
										{
											status: 'pending',
											text: 'Rewrite the totals over cents, rounding once per order',
										},
									]),
									planUpdate('plan-2', startedAt + 90_000, [
										{ status: 'completed', text: 'Read how the checkout computes totals' },
										{ status: 'in-progress', text: 'Add the Cents type and conversions' },
										{ status: 'pending', text: 'Migrate saved carts in place' },
										{ status: 'pending', text: 'Convert the wholesale feed' },
										{
											status: 'pending',
											text: 'Rewrite the totals over cents, rounding once per order',
										},
									]),
									planUpdate('plan-3', startedAt + 200_000, [
										{ status: 'completed', text: 'Read how the checkout computes totals' },
										{ status: 'completed', text: 'Add the Cents type and conversions' },
										{ status: 'in-progress', text: 'Migrate saved carts in place' },
										{ status: 'pending', text: 'Convert the wholesale feed' },
										{
											status: 'pending',
											text: 'Rewrite the totals over cents, rounding once per order',
										},
									]),
									scenarioRemark(
										'remark-1',
										startedAt + 300_000,
										'Migrating saved carts in place fails on carts saved before 2024; I’ll convert them on read instead, and leave the wholesale feed for finance.',
									),
									planUpdate('plan-4', startedAt + 320_000, [
										{ status: 'completed', text: 'Read how the checkout computes totals' },
										{ status: 'completed', text: 'Add the Cents type and conversions' },
										{ status: 'pending', text: 'Migrate saved carts in place' },
										{ status: 'pending', text: 'Convert the wholesale feed' },
										{
											status: 'in-progress',
											text: 'Rewrite the totals over cents, rounding once per order',
										},
									]),
								],
								null,
							),
						]),
						scenarioActivity('working', startedAt),
						{ plan: PROGRESS },
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestPlanProgress,
	},
];
