import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type { AgentConversation } from '../agent-conversation-model';
import type { ConversationActions, ConversationEarlierList } from '../agent-conversation-view';
import type { ScenarioStage } from './preview-scenario';
import { DONE, scenarioAnswer, scenarioTurn } from './scenario-builders';

/** How long the made-up Agent takes to list its conversations, and to go to one. */
const CONFIRM_MS = 600;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type EarlierConversation = ConversationEarlierList['conversations'][number];

/** One of the made-up conversations: when it was last active, counted back from now, and the rest. */
interface MadeUp extends Omit<EarlierConversation, 'lastActive' | 'open'> {
	readonly ago: number;
	readonly open?: EarlierConversation['open'];
}

/**
 * Made-up earlier conversations of the cart project, the newest first, some for each group of days:
 * one is open in another tab, which this page has none of to go to, and one outside the application;
 * one waits for its answer, one has no title, one a long one, and of the oldest nothing can be told.
 */
const EARLIER: readonly MadeUp[] = [
	{
		ago: HOUR / 2,
		id: 'earlier-coupons',
		last: {
			answer:
				'The discount is capped at the price of the items, and shipping comes off **after** that, so a full coupon with free shipping goes below zero.\n\nI now cap the total itself:\n\n- `applyCoupons` returns what is left to take off\n- `cartTotal` never goes under zero\n- two tests cover a full coupon, with and without free shipping',
			message:
				'A 100% coupon with free shipping gives a total of −4.99. Where does that come from?',
		},
		open: { show: () => false },
		title: 'Coupons that make the total negative',
	},
	{
		ago: 3 * HOUR,
		id: 'earlier-delivery',
		last: {
			answer: null,
			message:
				'Use the carrier’s own estimate where there is one, and ours only where there is none.',
		},
		title: 'Show how long delivery takes',
	},
	{
		ago: 4 * HOUR,
		id: 'earlier-tax',
		last: {
			answer:
				'**Per line.** The invoice shows the tax of each line, so the lines have to add up to the total. The change is in `cart/totals.ts`, and the three invoices you sent now match to the cent.',
			message: 'Should we round the tax per line or per order?',
		},
		open: { show: null },
		title: 'Round the tax per line, not per order',
	},
	{
		ago: 26 * HOUR,
		id: 'earlier-untitled',
		last: {
			answer:
				'It runs the type check, the linter and the unit tests, in that order, and stops at the first one that fails.',
			message: 'What does `pnpm check` do here?',
		},
		title: null,
	},
	{
		ago: 29 * HOUR,
		id: 'earlier-address',
		last: {
			answer: [
				'The address form now uses the shared fields, and what people typed stays when they go back a step.',
				'## What changed',
				'1. `AddressForm` reads its values from the checkout’s own state\n2. The country decides which fields show, from one table\n3. Postal codes are checked as the person leaves the field, not at every key',
				'```ts\nconst fields = ADDRESS_FIELDS[country] ?? ADDRESS_FIELDS.default;\n```',
				'## What to look at',
				'Ireland has no postal code in the old data. I left those addresses as they are and ask for one only where the person edits the address.',
				'The old form is gone, with its styles and its two tests that only checked its markup.',
			].join('\n\n'),
			message:
				'Move the address form in the checkout to the shared form fields.\nKeep what people typed when they go back a step, that got lost before.\nDon’t change how the summary looks.',
		},
		title:
			'Move the address form of the checkout to the shared fields and keep what people typed so far',
	},
	{
		ago: 3 * DAY,
		id: 'earlier-currency',
		last: {
			answer:
				'Prices follow the shopper’s country now, and the choice in the footer wins over it. Carts made before keep the currency they were made in.',
			message: null,
		},
		title: 'Show prices in the shopper’s currency',
	},
	{
		ago: 5 * DAY,
		id: 'earlier-images',
		last: {
			answer:
				'The product page loads 2.1 MB less: pictures below the fold load as they come into sight, in the size the screen needs.',
			message: 'The product page feels slow on a phone. Find out why.',
		},
		title: 'Make the product page load faster',
	},
	{
		ago: 9 * DAY,
		id: 'earlier-tests',
		last: {
			answer:
				'From 4 min 10 s to 48 s. The tests share one database now, and each cleans up after itself.',
			message: 'Good. How long do they take now?',
		},
		title: 'Speed up the checkout tests',
	},
	{
		ago: 16 * DAY,
		id: 'earlier-search',
		last: {
			answer:
				'Search finds “trainers” for “sneakers” now. The words that mean the same are in `search/synonyms.json`, for you to add to.',
			message: 'People search for sneakers and find nothing.',
		},
		title: 'Find products by other words for them',
	},
	{
		ago: 27 * DAY,
		id: 'earlier-wishlist',
		last: { answer: 'Done. The button is on the product page and in the list.', message: 'Go on.' },
		title: 'Save a product for later',
	},
	{ ago: 40 * DAY, id: 'earlier-refunds', last: null, title: 'Refund part of an order' },
	{ ago: 75 * DAY, id: 'earlier-setup', last: null, title: 'Set up the project' },
];

function listed({ ago, open = null, ...told }: MadeUp, now: number): EarlierConversation {
	return { ...told, lastActive: now - ago, open };
}

/** What a Session calls the conversation that shows: its title, else how its first message starts. */
function titleOf({ entries, title }: AgentConversation): string | null {
	const message = entries.find((entry) => entry.kind === 'turn')?.prompt?.text;
	return title ?? (message?.kind === 'inline' ? (message.text.split('\n')[0] ?? null) : null);
}

/** What was said last in the conversation that shows, as a Session reads it from its record. */
function lastOf({ entries }: AgentConversation): EarlierConversation['last'] {
	const last = entries.at(-1);
	if (last?.kind !== 'turn') return null;
	const answer = last.items.filter((item) => item.kind === 'assistant-message').at(-1);
	const message = last.prompt?.text;
	return {
		answer: answer?.text.kind === 'inline' ? answer.text.text : null,
		message: message?.kind === 'inline' ? message.text : null,
	};
}

/**
 * Lists the Agent's earlier conversations once a moment has passed, the first time failing where
 * `failsFirst`, with the one that shows among them once something was said in it, as a Session lists
 * them, and goes to the one picked once another moment has passed, with what was said last in it.
 * The page has no tabs to open one in, and says so, and the Agent's own page of them does not open.
 */
export function scenarioEarlier(
	stage: ScenarioStage,
	current: AgentConversation,
	failsFirst: boolean,
): Pick<
	ConversationActions,
	'earlierConversations' | 'manageConversations' | 'openConversationInTab' | 'resumeConversation'
> {
	let lists = 0;
	return {
		earlierConversations: () => {
			lists += 1;
			if (failsFirst && lists === 1) return stage.reply(CONFIRM_MS, null);
			const now = stage.now();
			const shown: readonly EarlierConversation[] =
				current.entries.length === 0
					? []
					: [
							{
								id: current.id,
								last: lastOf(current),
								lastActive: now,
								open: null,
								title: titleOf(current),
							},
						];
			return stage.reply(CONFIRM_MS, {
				conversations: [...shown, ...EARLIER.map((conversation) => listed(conversation, now))],
				more: true,
			});
		},
		manageConversations: () => stage.reply(CONFIRM_MS, DONE),
		openConversationInTab: () => stage.say(agentConversationPreviewMessages.newTabUnopenable),
		resumeConversation: (conversationId) => {
			const picked = EARLIER.find(({ id }) => id === conversationId);
			const { answer = null, message = null } = picked?.last ?? {};
			const at = stage.now() - (picked?.ago ?? 0);
			const items = answer === null ? [] : [scenarioAnswer('turn-1:answer', at, answer)];
			const conversation: AgentConversation = {
				...current,
				entries:
					picked?.last === null || picked === undefined
						? []
						: [scenarioTurn('turn-1', at, message ?? '', items, 60_000)],
				id: conversationId,
				title: picked?.title ?? null,
			};
			stage.after(CONFIRM_MS, () => stage.update((snapshot) => ({ ...snapshot, conversation })));
			return stage.reply(CONFIRM_MS, DONE);
		},
	};
}
