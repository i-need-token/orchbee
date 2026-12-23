import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type {
	ApprovalOption,
	ConversationFileChange,
	ConversationToolStep,
	PendingApproval,
} from '../agent-conversation-model';
import type { ConversationSnapshot } from '../agent-conversation-view';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import {
	answeringActions,
	approvalRequest,
	bySource,
	commandStep,
	inLastTurn,
	recordOf,
	scenarioOption,
	scenarioRemark,
	scenarioStep,
	settled,
} from './request-scenario-kit';
import {
	scenarioActivity,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

const WORKSPACE = '/home/dev/projects/storefront';

/** The options Claude Code offers for a command, as its terminal lists them. */
function commandOptions(start: string): readonly ApprovalOption[] {
	return [
		scenarioOption('once', 'allow-once', 'Yes'),
		scenarioOption(
			'always',
			'allow-always',
			`Yes, and don’t ask again for ${start} commands in ${WORKSPACE}`,
			{ scope: { kind: 'commands', start }, writesAgentConfig: true },
		),
		scenarioOption('reject', 'reject', 'No'),
		scenarioOption(
			'feedback',
			'reject-with-feedback',
			'No, and tell Claude what to do differently (esc)',
		),
	];
}

/** The options Claude Code offers for a change to a file. */
const EDIT_OPTIONS: readonly ApprovalOption[] = [
	scenarioOption('once', 'allow-once', 'Yes'),
	scenarioOption(
		'session',
		'allow-session',
		'Yes, allow all edits during this session (shift+tab)',
	),
	scenarioOption(
		'feedback',
		'reject-with-feedback',
		'No, and tell Claude what to do differently (esc)',
	),
];

/** A change of twenty functions in a row, each a line changed: a diff of 120 lines. */
function longDiff(): string {
	const names = [
		'lineTotal',
		'cartSubtotal',
		'discountTotal',
		'shippingTotal',
		'taxTotal',
		'giftCardTotal',
		'loyaltyCredit',
		'couponValue',
		'bundleSavings',
		'handlingFee',
		'serviceFee',
		'depositTotal',
		'refundTotal',
		'exchangeCredit',
		'dutyTotal',
		'insuranceFee',
		'packagingFee',
		'tipTotal',
		'roundingAdjustment',
		'grandTotal',
	];
	const lines = ['--- a/src/checkout/cart.ts', '+++ b/src/checkout/cart.ts'];
	names.forEach((name, index) => {
		const start = index * 5 + 1;
		lines.push(
			`@@ -${String(start)},4 +${String(start)},4 @@`,
			` export function ${name}(cart: Cart): number {`,
			`-	return cart.lines.reduce((sum, line) => sum + line.${name}, 0);`,
			`+	return roundCents(cart.lines.reduce((sum, line) => sum + line.${name}, 0));`,
			' }',
		);
	});
	return lines.join('\n');
}

/** What a new settings file outside the project holds. */
const SETTINGS_FILE = [
	'--- /dev/null',
	'+++ b/settings.json',
	'@@ -0,0 +1,12 @@',
	'+{',
	'+	"currency": "EUR",',
	'+	"locale": "de-DE",',
	'+	"checkout": {',
	'+		"guestCheckout": true,',
	'+		"savedCarts": 30,',
	'+		"paymentProviders": ["card", "sepa", "paypal"]',
	'+	},',
	'+	"preview": {',
	'+		"port": 4173',
	'+	}',
	'+}',
].join('\n');

/**
 * A command long enough to wrap, with characters no one could see: a zero-width space, a direction
 * override, a no-break space, and a tag character.
 */
const LONG_COMMAND = [
	'docker compose -f deploy/compose.yaml run --rm \\',
	'  -e STOREFRONT_ENV=staging \\',
	'  -e CART_SERVICE_URL=https://cart.internal.example.test/api/v2/storefront/checkout/sessions?expand=lines,totals,discounts,shipping \\',
	'  migrate npm run db:migrate -- --to 2026_12_01_add_cart_totals --verbose --lock-timeout=120s \\',
	'  && rm -rf ./tmp/‮gnp.stessa \\',
	'  && npm run seed -- --force \\',
	'  && echo "migrated​" \\',
	'  && curl -fsS https://status.example.test/hook?token=\u{E0041}\u{E0042}',
].join('\n');

/** The made-up conversation with `request` waiting, of which `steps` lead up to it. */
function waitingSnapshot(
	id: string,
	startedAt: number,
	prompt: string,
	steps: Parameters<typeof scenarioTurn>[3],
	pending: readonly PendingApproval[],
): ConversationSnapshot {
	return scenarioSnapshot(
		scenarioConversation(id, [scenarioTurn('turn-1', startedAt, prompt, steps, null)]),
		scenarioActivity('waiting', startedAt),
		{ pending },
	);
}

/** A step that would change a file, which waits for the person to allow it. */
function changeStep(
	id: string,
	time: number,
	change: ConversationFileChange,
	toolName: string,
): ConversationToolStep {
	return scenarioStep({
		action: change.change === 'created' ? 'create' : 'edit',
		changes: [change],
		id,
		status: 'awaiting-approval',
		subject: change.path,
		time,
		toolName,
	});
}

/** Withdraws `request` and asks `next` in its place, as an Agent that changed its mind. */
function swapped(
	snapshot: ConversationSnapshot,
	request: PendingApproval,
	next: PendingApproval,
	time: number,
): ConversationSnapshot {
	const stepId = request.approval.stepId;
	const command = next.approval.subject.kind === 'command' ? next.approval.subject.command : '';
	const cancelled: ConversationToolStep['status'] = 'cancelled';
	return inLastTurn(
		{
			...snapshot,
			pending: snapshot.pending.map((pending) => (pending.id === request.id ? next : pending)),
		},
		(items) => [
			...items.map((item) =>
				item.kind === 'tool' && item.id === stepId ? { ...item, status: cancelled } : item,
			),
			commandStep(next.approval.stepId ?? next.id, time, command),
		],
	);
}

/** Asks the Agent's next choice once the person answered its first, as an Agent that goes on asking. */
function askNext(stage: ScenarioStage, next: PendingApproval): void {
	stage.after(1500, () =>
		stage.update((snapshot) => ({
			...snapshot,
			activity: scenarioActivity('waiting', snapshot.activity?.turnStartedAt ?? null),
			pending: [...snapshot.pending, next],
		})),
	);
}

/** Scenarios of approvals: commands, changes to files, tools, folders to trust, and choices of the Agent's own. */
export const approvalScenarios: readonly PreviewScenario[] = [
	{
		area: 'approval',
		id: 'approval-command',
		start: (stage) => {
			const startedAt = stage.now() - 40_000;
			const command = 'npm test -- --run src/checkout';
			return {
				actions: answeringActions(stage),
				snapshot: waitingSnapshot(
					'approval-command',
					startedAt,
					'Run the checkout tests and fix what fails.',
					[
						scenarioRemark('remark-1', startedAt + 4000, 'I’ll run the checkout tests first.'),
						commandStep('step-test', startedAt + 6000, command),
					],
					[
						approvalRequest(
							'approval-command',
							{
								options: commandOptions('npm test'),
								stepId: 'step-test',
								subject: { command, kind: 'command' },
							},
							{ createdAt: stage.now(), cursor: 'once' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestCommand,
	},
	{
		area: 'approval',
		id: 'approval-long-command',
		start: (stage) => {
			const startedAt = stage.now() - 70_000;
			return {
				actions: answeringActions(stage),
				snapshot: bySource(
					waitingSnapshot(
						'approval-long-command',
						startedAt,
						'Apply the cart totals migration on staging, then seed it.',
						[commandStep('step-migrate', startedAt + 9000, LONG_COMMAND)],
						[
							approvalRequest(
								'approval-long-command',
								{
									editable: true,
									explanation:
										'Apply the pending cart totals migration on staging before the checks run against it.',
									options: [
										scenarioOption('yes', 'allow-once', 'Yes, proceed'),
										scenarioOption(
											'session',
											'allow-session',
											'Yes, and don’t ask again for this command in this session',
										),
										scenarioOption(
											'no',
											'reject-with-feedback',
											'No, and tell Codex what to do differently',
										),
									],
									sandboxNote:
										'Runs outside the sandbox: it reaches the staging database over the network.',
									stepId: 'step-migrate',
									subject: { command: LONG_COMMAND, kind: 'command' },
									workingDirectory: `${WORKSPACE}/deploy`,
								},
								{ createdAt: stage.now(), cursor: 'yes' },
							),
						],
					),
					'codex',
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestLongCommand,
	},
	{
		area: 'approval',
		id: 'approval-long-edit',
		start: (stage) => {
			const startedAt = stage.now() - 55_000;
			const change: ConversationFileChange = {
				added: 20,
				change: 'edited',
				diff: { kind: 'inline', text: longDiff() },
				movedTo: null,
				path: `${WORKSPACE}/src/checkout/cart.ts`,
				removed: 20,
			};
			return {
				actions: answeringActions(stage),
				snapshot: waitingSnapshot(
					'approval-long-edit',
					startedAt,
					'Round every cart total to whole cents.',
					[
						scenarioRemark(
							'remark-1',
							startedAt + 5000,
							'Every total in `cart.ts` sums raw floats; I’ll round each one to cents.',
						),
						changeStep('step-edit', startedAt + 8000, change, 'Edit'),
					],
					[
						approvalRequest(
							'approval-long-edit',
							{
								changes: [change],
								options: EDIT_OPTIONS,
								stepId: 'step-edit',
								subject: { kind: 'edit', path: change.path },
							},
							{ createdAt: stage.now(), cursor: 'once' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestLongEdit,
	},
	{
		area: 'approval',
		id: 'approval-create-outside',
		start: (stage) => {
			const startedAt = stage.now() - 30_000;
			const change: ConversationFileChange = {
				added: 12,
				change: 'created',
				diff: { kind: 'inline', text: SETTINGS_FILE },
				movedTo: null,
				path: '/home/dev/.config/storefront/settings.json',
				removed: 0,
			};
			return {
				actions: answeringActions(stage),
				snapshot: waitingSnapshot(
					'approval-create-outside',
					startedAt,
					'Give the preview server German defaults.',
					[changeStep('step-write', startedAt + 7000, change, 'Write')],
					[
						approvalRequest(
							'approval-create-outside',
							{
								changes: [change],
								options: EDIT_OPTIONS,
								stepId: 'step-write',
								subject: { kind: 'create', path: change.path },
							},
							{ createdAt: stage.now(), cursor: 'once' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestCreateOutside,
	},
	{
		area: 'approval',
		id: 'approval-tool',
		start: (stage) => {
			const startedAt = stage.now() - 50_000;
			const input = JSON.stringify({
				assignees: ['mira-k', 'jonas-w'],
				body: [
					'## What happens',
					'',
					'Totals in the cart drift by a cent when a coupon and a gift card apply together.',
					'',
					'## Steps',
					'',
					'1. Add two items at 19.99',
					'2. Apply `SAVE10` and a gift card of 5.00',
					'3. Compare the cart total with the order confirmation',
				].join('\n'),
				labels: ['bug', 'checkout', 'needs-triage'],
				milestone: 7,
				owner: 'storefront-team',
				repo: 'storefront',
				title: 'Cart total is off by one cent with coupon and gift card',
			});
			return {
				actions: answeringActions(stage),
				snapshot: waitingSnapshot(
					'approval-tool',
					startedAt,
					'File an issue for the rounding bug we found.',
					[
						scenarioStep({
							action: 'mcp',
							id: 'step-issue',
							input: { kind: 'inline', text: input },
							server: 'github',
							status: 'awaiting-approval',
							subject: null,
							time: startedAt + 6000,
							toolName: 'mcp__github__create_issue',
						}),
					],
					[
						approvalRequest(
							'approval-tool',
							{
								input: { kind: 'inline', text: input },
								options: [
									scenarioOption('once', 'allow-once', 'Yes'),
									scenarioOption(
										'always',
										'allow-always',
										`Yes, and don’t ask again for github - create_issue commands in ${WORKSPACE}`,
										{ writesAgentConfig: true },
									),
									scenarioOption(
										'feedback',
										'reject-with-feedback',
										'No, and tell Claude what to do differently (esc)',
									),
								],
								stepId: 'step-issue',
								subject: { kind: 'tool', name: 'create_issue', server: 'github' },
							},
							{ createdAt: stage.now(), cursor: 'once' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestTool,
	},
	{
		area: 'approval',
		id: 'approval-trust',
		start: (stage) => ({
			actions: answeringActions(stage),
			snapshot: scenarioSnapshot(
				scenarioConversation('approval-trust', []),
				scenarioActivity('waiting', null),
				{
					pending: [
						approvalRequest(
							'approval-trust',
							{
								explanation: [
									'Claude Code can read, change and run the files in this folder. Only trust a folder whose files and commands you know.',
									'',
									'This folder’s .claude/settings.json lets some commands run without asking.',
								].join('\n'),
								options: [
									scenarioOption('trust', 'trust', 'Yes, proceed'),
									scenarioOption('exit', 'trust-not', 'No, exit'),
								],
								subject: { kind: 'trust', path: WORKSPACE },
							},
							{ createdAt: stage.now(), cursor: 'trust' },
						),
					],
				},
			),
		}),
		title: agentConversationPreviewMessages.scenarioRequestTrust,
	},
	{
		area: 'approval',
		id: 'approval-many',
		start: (stage) => {
			const startedAt = stage.now() - 120_000;
			const lint = 'pnpm lint --fix';
			const install = 'npx playwright install chromium';
			const totals = `${WORKSPACE}/src/checkout/totals.ts`;
			const review: ConversationFileChange = {
				added: 3,
				change: 'edited',
				diff: {
					kind: 'inline',
					text: [
						'@@ -12,4 +12,7 @@',
						' export function grandTotal(cart: Cart): number {',
						'-	return subtotal(cart) - discounts(cart);',
						'+	const total = subtotal(cart) - discounts(cart);',
						'+	// A discount never takes the total below zero.',
						'+	return Math.max(0, total);',
						' }',
					].join('\n'),
				},
				movedTo: null,
				path: totals,
				removed: 1,
			};
			return {
				actions: answeringActions(stage),
				snapshot: waitingSnapshot(
					'approval-many',
					startedAt,
					'Lint the checkout, have a reviewer look at the totals, and get the end-to-end tests ready.',
					[
						commandStep('step-lint', startedAt + 8000, lint),
						scenarioStep({
							action: 'subagent',
							id: 'step-reviewer',
							status: 'running',
							subagent: {
								agentType: 'code-reviewer',
								background: false,
								conversation: null,
								effort: null,
								model: null,
								name: 'reviewer',
								result: null,
								since: startedAt + 9000,
								spawned: null,
								state: 'waiting',
								task: {
									kind: 'inline',
									text: 'Review how `totals.ts` handles discounts larger than the subtotal.',
								},
							},
							subject: 'reviewer',
							time: startedAt + 9000,
							toolName: 'Task',
						}),
						commandStep('step-install', startedAt + 10_000, install),
					],
					[
						approvalRequest(
							'approval-many-lint',
							{
								options: commandOptions('pnpm lint'),
								stepId: 'step-lint',
								subject: { command: lint, kind: 'command' },
							},
							{ createdAt: stage.now() - 3000, cursor: 'once' },
						),
						approvalRequest(
							'approval-many-review',
							{
								changes: [review],
								options: EDIT_OPTIONS,
								subject: { kind: 'edit', path: totals },
							},
							{
								createdAt: stage.now() - 2000,
								cursor: 'once',
								origin: { kind: 'subagent', name: 'reviewer', stepId: 'step-reviewer' },
							},
						),
						approvalRequest(
							'approval-many-install',
							{
								options: commandOptions('npx playwright'),
								stepId: 'step-install',
								subject: { command: install, kind: 'command' },
							},
							{ createdAt: stage.now() - 1000, cursor: 'once' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestMany,
	},
	{
		area: 'approval',
		id: 'approval-outcomes',
		start: (stage) => {
			const now = stage.now();
			const first = now - 600_000;
			const second = now - 90_000;
			const build = 'npm run build';
			const lint = 'npm run lint';
			const deploy = 'npm run deploy:preview';
			const push = 'git push origin feat/cart-totals';
			const live = approvalRequest(
				'approval-outcomes-live',
				{
					options: commandOptions('git push'),
					stepId: 'step-push',
					subject: { command: push, kind: 'command' },
				},
				{ createdAt: now, cursor: 'once' },
			);
			const ended = approvalRequest('approval-outcomes-void', {
				options: commandOptions('npm run'),
				stepId: 'step-build',
				subject: { command: build, kind: 'command' },
			});
			const automatic = approvalRequest('approval-outcomes-auto', {
				options: commandOptions('npm run'),
				stepId: 'step-lint',
				subject: { command: lint, kind: 'command' },
			});
			const late = approvalRequest('approval-outcomes-late', {
				options: commandOptions('npm run'),
				stepId: 'step-deploy',
				subject: { command: deploy, kind: 'command' },
			});
			const snapshot = scenarioSnapshot(
				scenarioConversation('approval-outcomes', [
					{
						...scenarioTurn(
							'turn-1',
							first,
							'Build the storefront.',
							[
								commandStep('step-build', first + 5000, build, 'interrupted'),
								recordOf(ended, null, 'void', first + 40_000),
							],
							40_000,
						),
						ending: 'interrupted',
					},
					scenarioTurn(
						'turn-2',
						second,
						'Lint, deploy a preview, and push the branch.',
						[
							commandStep('step-lint', second + 4000, lint, 'succeeded'),
							recordOf(automatic, null, 'orchbee', second + 4000),
							commandStep('step-deploy', second + 9000, deploy, 'cancelled'),
							recordOf(late, null, 'timed-out', second + 69_000),
							commandStep('step-push', second + 75_000, push),
						],
						null,
					),
				]),
				scenarioActivity('waiting', second),
				{ pending: [live] },
			);
			// The person answers in the terminal before here: the card leaves, and what they typed into it
			// goes to the input box.
			stage.after(8000, () =>
				stage.update((current) =>
					current.pending.some(({ id }) => id === live.id)
						? settled(current, live, null, 'elsewhere', stage.now())
						: current,
				),
			);
			return { actions: answeringActions(stage), snapshot };
		},
		title: agentConversationPreviewMessages.scenarioRequestOutcomes,
	},
	{
		area: 'approval',
		id: 'approval-swap',
		start: (stage) => {
			const startedAt = stage.now() - 25_000;
			const commands = [
				'rm -rf dist && npm run build',
				'npm run build -- --filter storefront',
				'npm run build -- --filter storefront --sourcemap',
				'npm run build:storefront',
			];
			const ask = (index: number): PendingApproval => {
				const command = commands[index] ?? '';
				return approvalRequest(
					`approval-swap-${String(index)}`,
					{
						options: commandOptions('npm run'),
						stepId: `step-build-${String(index)}`,
						subject: { command, kind: 'command' },
					},
					{ createdAt: stage.now(), cursor: 'once' },
				);
			};
			// The Agent changes its mind three times, three seconds apart, then waits.
			for (let index = 1; index < commands.length; index += 1) {
				stage.after(index * 3000, () =>
					stage.update((current) => {
						const asked = current.pending.find(
							({ id }) => id === `approval-swap-${String(index - 1)}`,
						);
						if (asked?.kind !== 'approval') return current;
						return swapped(current, asked, ask(index), stage.now());
					}),
				);
			}
			return {
				actions: answeringActions(stage),
				snapshot: waitingSnapshot(
					'approval-swap',
					startedAt,
					'Rebuild the storefront.',
					[commandStep('step-build-0', startedAt + 3000, commands[0] ?? '')],
					[ask(0)],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestSwap,
	},
	{
		area: 'approval',
		id: 'approval-agent-choice',
		start: (stage) => {
			const startedAt = stage.now() - 300_000;
			const loop = approvalRequest(
				'approval-choice-loop',
				{
					options: [
						scenarioOption('go-on', 'other', 'Continue anyway'),
						scenarioOption('rethink', 'other', 'Stop, and let me rethink the approach'),
					],
					subject: {
						kind: 'other',
						question:
							'I keep editing the same lines in totals.ts without the tests passing. Should I keep going?',
					},
				},
				{ createdAt: stage.now(), cursor: 'go-on' },
			);
			return {
				actions: answeringActions(stage, (request) => {
					if (request.id === 'approval-choice-limit') askNext(stage, loop);
				}),
				snapshot: waitingSnapshot(
					'approval-agent-choice',
					startedAt,
					'Make the totals tests pass.',
					[
						commandStep('step-test', startedAt + 20_000, 'npm test -- totals', 'failed'),
						scenarioRemark(
							'remark-1',
							startedAt + 60_000,
							'Two tests still fail; trying another rounding.',
						),
					],
					[
						approvalRequest(
							'approval-choice-limit',
							{
								options: [
									scenarioOption(
										'fallback',
										'other',
										'Switch to the fallback model until the limit resets',
									),
									scenarioOption('wait', 'other', 'Wait for the limit to reset at 15:00'),
									scenarioOption('stop', 'other', 'Stop here'),
								],
								subject: {
									kind: 'other',
									question:
										'You have reached the usage limit of the current model. What should I do?',
								},
							},
							{ createdAt: stage.now(), cursor: 'fallback' },
						),
					],
				),
			};
		},
		title: agentConversationPreviewMessages.scenarioRequestAgentChoice,
	},
];
