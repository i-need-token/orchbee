import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type {
	ConversationFileChange,
	ConversationItem,
	ConversationThinking,
	ConversationToolStep,
} from '../agent-conversation-model';
import type { ConversationSnapshot } from '../agent-conversation-view';
import { scenarioDraft, scenarioSend } from './composer-scenario-agent';
import { CAPABLE, cartConversation, claudeControls } from './composer-scenario-data';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import { inLastTurn, scenarioRemark, scenarioStep } from './request-scenario-kit';
import {
	scenarioActivity,
	scenarioAnswer,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

/** The folder the made-up Agent works in, where the files its steps name are. */
const FOLDER = '/home/dev/projects/storefront';

const TOTALS = 'cart/totals.ts';
const PAGE = 'cart/CartPage.tsx';
const TEST = 'cart/totals.test.ts';
/** The files the made-up folder holds, as the turn's answer names them. */
const FILES = [TOTALS, PAGE, TEST];

const TOTALS_DIFF = `@@ -12,3 +12,9 @@ export function cartTotal(
 export function cartTotal(items: readonly CartItem[], discount: number): number {
-	return roundCents(subtotal(items) - discount);
+	const discounted = subtotal(items) - discount;
+	return roundCents(discounted + taxOf(discounted));
+}
+
+/** The tax on \`amount\`, at the store's rate. */
+function taxOf(amount: number): number {
+	return amount * TAX_RATE;
 }
`;

const PAGE_DIFF = `@@ -30,5 +30,8 @@ export function CartPage() {
 	return (
 		<section>
-			<Total value={cartTotal(items, discount)} />
+			<Total
+				label='Total with tax'
+				value={cartTotal(items, discount)}
+			/>
 		</section>
 	);
`;

const TEST_DIFF = `@@ -21,3 +21,3 @@ describe('cartTotal', () => {
 	it('shows the total with tax', () => {
-		expect(cartTotal(items, 0)).toBe(10.0);
+		expect(cartTotal(items, 0)).toBe(10.8);
 	});
`;

const FAILED_RUN = ` RUN  v3.2.4 ${FOLDER}

 ✓ cart/totals.test.ts > rounds once, after tax
 ✗ cart/totals.test.ts > shows the total with tax
   → expected 10.8 to be 10

 Test Files  1 failed (1)
      Tests  1 failed | 17 passed (18)`;

const PASSED_RUN = ` RUN  v3.2.4 ${FOLDER}

 ✓ cart/totals.test.ts (18 tests) 41ms

 Test Files  1 passed (1)
      Tests  18 passed (18)`;

const ANSWER = `The cart page now shows the total with tax, and all 18 cart tests pass.

| File | What changed |
| --- | --- |
| \`cart/totals.ts\` | Adds the tax once, after the discount |
| \`cart/CartPage.tsx\` | Shows the total with tax |
| \`cart/totals.test.ts\` | Expects the total with tax |

The rate comes from \`cart/tax-rates.json\`, which I left as it was. The rounding is in [totals.ts](file://${FOLDER}/cart/totals.ts).`;

/** What the turn holds next, once the time it takes has passed since the last change. */
interface Beat {
	readonly afterMs: number;
	readonly change: (items: readonly ConversationItem[]) => readonly ConversationItem[];
}

function thinking(id: string, time: number, text: string): ConversationThinking {
	return {
		durationMs: null,
		heading: false,
		id,
		kind: 'thinking',
		text: { kind: 'inline', text },
		time,
	};
}

function read(id: string, time: number, file: string): ConversationToolStep {
	return scenarioStep({
		action: 'read',
		id,
		status: 'running',
		subject: `${FOLDER}/${file}`,
		time,
		toolName: 'Read',
	});
}

function edit(id: string, time: number, file: string): ConversationToolStep {
	return scenarioStep({
		action: 'edit',
		id,
		status: 'running',
		subject: `${FOLDER}/${file}`,
		time,
		toolName: 'Edit',
	});
}

function edited(
	file: string,
	added: number,
	removed: number,
	diff: string,
): ConversationFileChange {
	return {
		added,
		change: 'edited',
		diff: { kind: 'inline', text: diff },
		movedTo: null,
		path: `${FOLDER}/${file}`,
		removed,
	};
}

function run(id: string, time: number, description: string): ConversationToolStep {
	return scenarioStep({
		action: 'run',
		command: {
			commandLine: 'npm test -- cart',
			description,
			exitCode: null,
			exitNote: null,
			stdin: [],
			workingDirectory: null,
		},
		id,
		status: 'running',
		subject: 'npm test -- cart',
		time,
		toolName: 'Bash',
	});
}

/** The items with `item` changed as `change` says, where it is among them. */
function changed<Item extends ConversationItem>(
	items: readonly ConversationItem[],
	id: string,
	change: (item: Item) => Item,
	is: (item: ConversationItem) => item is Item,
): readonly ConversationItem[] {
	return items.map((item) => (item.id === id && is(item) ? change(item) : item));
}

function isStep(item: ConversationItem): item is ConversationToolStep {
	return item.kind === 'tool';
}

function isThinking(item: ConversationItem): item is ConversationThinking {
	return item.kind === 'thinking';
}

/** The step `id` ended as `ending` says. */
function ended(
	id: string,
	ending: Partial<ConversationToolStep>,
): (items: readonly ConversationItem[]) => readonly ConversationItem[] {
	return (items) => changed(items, id, (step) => ({ ...step, ...ending }), isStep);
}

/** The thinking `id` ended after `durationMs`. */
function thought(id: string, durationMs: number): Beat['change'] {
	return (items) => changed(items, id, (item) => ({ ...item, durationMs }), isThinking);
}

/** The command `id` wrote `text` so far. */
function output(id: string, text: string): Beat['change'] {
	return ended(id, { output: { kind: 'inline', text } });
}

/** Changes made one after another. */
function together(...changes: readonly Beat['change'][]): Beat['change'] {
	return (items) => {
		let held = items;
		for (const change of changes) held = change(held);
		return held;
	};
}

/** `added` after what the turn holds. */
function add(...added: readonly ConversationItem[]): Beat['change'] {
	return (items) => [...items, ...added];
}

/** The answer as written so far, still being written where `writing`. */
function answer(time: number, text: string, writing: boolean): Beat['change'] {
	return (items) => [
		...items.filter((item) => item.id !== 'steps:answer'),
		scenarioAnswer('steps:answer', time, text, writing),
	];
}

/**
 * The turn as it goes, a beat at a time: it thinks, reads two files and searches, says what it will
 * do, edits two files, runs the tests, which fail, thinks again, fixes the test, runs them again,
 * which pass, and answers.
 */
function beats(startedAt: number): readonly Beat[] {
	const at = (ms: number): number => startedAt + ms;
	const first = 'The total skips tax. Look at how the cart sums it before changing anything.';
	const second = 'The test still expects the total without tax; the test is what is out of date.';
	return [
		{ afterMs: 600, change: add(thinking('steps:think-1', at(600), first)) },
		{
			afterMs: 1400,
			change: together(thought('steps:think-1', 1400), add(read('steps:read-1', at(2000), TOTALS))),
		},
		{
			afterMs: 900,
			change: together(
				ended('steps:read-1', { durationMs: 300, status: 'succeeded' }),
				add(read('steps:read-2', at(2900), PAGE)),
			),
		},
		{
			afterMs: 900,
			change: together(
				ended('steps:read-2', { durationMs: 200, status: 'succeeded' }),
				add(
					scenarioStep({
						action: 'search',
						id: 'steps:search',
						status: 'running',
						subject: 'TAX_RATE',
						time: at(3800),
						toolName: 'Grep',
					}),
				),
			),
		},
		{
			afterMs: 900,
			change: together(
				ended('steps:search', { durationMs: 100, matches: 3, status: 'succeeded' }),
				add(
					scenarioRemark(
						'steps:remark',
						at(4700),
						'The cart sums the total before tax. I’ll add the tax in `cart/totals.ts` and show it on the cart page.',
					),
				),
			),
		},
		{ afterMs: 1200, change: add(edit('steps:edit-1', at(5900), TOTALS)) },
		{
			afterMs: 1000,
			change: together(
				ended('steps:edit-1', {
					changes: [edited(TOTALS, 7, 1, TOTALS_DIFF)],
					durationMs: 400,
					status: 'succeeded',
				}),
				add(edit('steps:edit-2', at(6900), PAGE)),
			),
		},
		{
			afterMs: 900,
			change: together(
				ended('steps:edit-2', {
					changes: [edited(PAGE, 4, 1, PAGE_DIFF)],
					durationMs: 300,
					status: 'succeeded',
				}),
				add(run('steps:test-1', at(7800), 'Check the cart tests')),
			),
		},
		{ afterMs: 900, change: output('steps:test-1', FAILED_RUN.split('\n').slice(0, 3).join('\n')) },
		{ afterMs: 900, change: output('steps:test-1', FAILED_RUN.split('\n').slice(0, 6).join('\n')) },
		{
			afterMs: 1000,
			change: ended('steps:test-1', {
				command: {
					commandLine: 'npm test -- cart',
					description: 'Check the cart tests',
					exitCode: 1,
					exitNote: null,
					stdin: [],
					workingDirectory: null,
				},
				durationMs: 2800,
				output: { kind: 'inline', text: FAILED_RUN },
				status: 'failed',
			}),
		},
		{ afterMs: 800, change: add(thinking('steps:think-2', at(11_400), second)) },
		{
			afterMs: 1200,
			change: together(thought('steps:think-2', 1200), add(edit('steps:edit-3', at(12_600), TEST))),
		},
		{
			afterMs: 800,
			change: together(
				ended('steps:edit-3', {
					changes: [edited(TEST, 1, 1, TEST_DIFF)],
					durationMs: 200,
					status: 'succeeded',
				}),
				add(run('steps:test-2', at(13_400), 'Check the cart tests again')),
			),
		},
		{
			afterMs: 1000,
			change: output('steps:test-2', PASSED_RUN.split('\n').slice(0, 3).join('\n')),
		},
		{
			afterMs: 1000,
			change: ended('steps:test-2', {
				command: {
					commandLine: 'npm test -- cart',
					description: 'Check the cart tests again',
					exitCode: 0,
					exitNote: null,
					stdin: [],
					workingDirectory: null,
				},
				durationMs: 2000,
				output: { kind: 'inline', text: PASSED_RUN },
				status: 'succeeded',
			}),
		},
		{ afterMs: 800, change: answer(at(16_200), ANSWER.slice(0, 72), true) },
		{ afterMs: 800, change: answer(at(16_200), ANSWER.slice(0, 260), true) },
		{ afterMs: 800, change: answer(at(16_200), ANSWER, false) },
	];
}

/** Plays the turn's beats one after another, then ends the turn. */
function play(stage: ScenarioStage, startedAt: number): void {
	let elapsed = 0;
	for (const beat of beats(startedAt)) {
		elapsed += beat.afterMs;
		stage.after(elapsed, () => stage.update((snapshot) => inLastTurn(snapshot, beat.change)));
	}
	const durationMs = elapsed + 400;
	stage.after(durationMs, () =>
		stage.update(
			(snapshot): ConversationSnapshot => ({
				...snapshot,
				activity: scenarioActivity('idle', null),
				conversation: {
					...snapshot.conversation,
					entries: snapshot.conversation.entries.map((entry) =>
						entry.id === 'turn-steps' && entry.kind === 'turn'
							? { ...entry, durationMs, ending: 'completed' }
							: entry,
					),
				},
			}),
		),
	);
}

/**
 * A turn that plays step by step from its start to its answer, with thinking, reads, a search, a
 * remark, edits, a command that fails and one that passes, to watch the turn under way fold as it
 * goes and end. The answer names the files the made-up folder holds.
 */
export const stepsScenario: PreviewScenario = {
	area: 'conversation',
	files: FILES,
	id: 'conversation-steps',
	start: (stage) => {
		const startedAt = stage.now();
		const conversation = cartConversation('conversation-steps', stage);
		const turn = scenarioTurn(
			'turn-steps',
			startedAt,
			'Show the cart total with tax, and make sure the cart tests still pass.',
			[],
			null,
		);
		play(stage, startedAt);
		return {
			actions: {
				...scenarioDraft(''),
				send: scenarioSend(stage, { kind: 'taken' }),
			},
			snapshot: scenarioSnapshot(
				{ ...conversation, entries: [...conversation.entries, turn] },
				scenarioActivity('working', startedAt),
				{ autoAllow: 'off', capabilities: CAPABLE, controls: claudeControls() },
			),
		};
	},
	title: agentConversationPreviewMessages.scenarioConversationSteps,
};
