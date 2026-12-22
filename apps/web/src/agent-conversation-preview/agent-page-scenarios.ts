import {
	agentConversationPreviewMessages as messages,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentPage,
	AgentPageAction,
	AgentPageChoice,
	AgentPageRow,
	AgentPageStep,
} from '../agent-conversation-model';
import type { ConversationActionResult, ConversationActions } from '../agent-conversation-view';
import { CAPABLE, antigravityControls, cartConversation } from './composer-scenario-data';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import { DONE, scenarioActivity, scenarioSnapshot } from './scenario-builders';

/** How long the made-up Agent takes to do what the person does on a page. */
const STEP_MS = 350;

function row(
	kind: AgentPageRow['kind'],
	text: string,
	more: Partial<AgentPageRow> = {},
): AgentPageRow {
	return { checked: null, kind, marked: false, nested: false, text, value: null, ...more };
}

function choice(
	text: string,
	value: string | null = null,
	more: Partial<AgentPageRow> = {},
): AgentPageRow {
	return row('choice', text, { value, ...more });
}

function texts(...lines: readonly string[]): AgentPageRow[] {
	return lines.map((line) => row('text', line));
}

/** What a page takes, by the key Antigravity CLI names for it; a star is for one of its choices. */
function takes(...actions: readonly string[]): AgentPageAction[] {
	return actions.map((action) => {
		const [key = '', named = ''] = action.split('=', 2);
		return { key, label: named.replace(/\*$/u, ''), onRow: named.endsWith('*') };
	});
}

function agentPage(title: string, page: Partial<AgentPage>): AgentPage {
	const rows = page.rows ?? [];
	const first = rows.findIndex(({ kind }) => kind === 'choice');
	return {
		actions: [],
		ask: null,
		closable: true,
		field: null,
		note: null,
		tabs: [],
		window: null,
		...page,
		rows: rows.map((one, index) => (index === first ? { ...one, marked: true } : one)),
		title,
	};
}

/** What the made-up Agent's settings can be set to. */
const VALUES: ReadonlyMap<string, readonly string[]> = new Map([
	['Agent Mode', ['default', 'accept-edits', 'plan']],
	['Animation Speed', ['slow', 'medium', 'fast']],
	['Artifact Review', ['asks for review', 'always proceeds']],
	['Tool Permission', ['request-review', 'always-proceed', 'strict']],
]);

const SETTINGS = agentPage('Settings', {
	actions: takes('enter=Select*'),
	field: { fillable: false, hint: null, search: true, text: '' },
	rows: [
		choice('Agent Mode', 'default'),
		choice('Animation Speed', 'medium'),
		choice('Artifact Review', 'asks for review'),
		choice('Conversation Picker Grouping', 'none'),
		choice('Copy on Select', 'on'),
		choice('Editor', 'auto ($EDITOR)'),
		choice('Enable Telemetry', 'off'),
		choice('Notifications', 'off'),
		choice('Queued Messages', 'Queue'),
		choice('Show Tips', 'off'),
		choice('Tool Permission', 'request-review'),
		...texts(
			'',
			"  'default': standard behavior. 'accept-edits': auto-approve file edits, prompt for commands.",
			"  'plan': research and plan without making changes",
		),
	],
});

const PLUGINS = agentPage('Plugins', {
	actions: takes('enter=Expand Details*', 'ctrl+s=Install*'),
	field: { fillable: true, hint: 'Type to search plugins...', search: true, text: '' },
	rows: [
		choice('+ Install from local directory...'),
		row('heading', 'Google Workspace'),
		choice('gdocs', 'Read, draft, and edit docs.'),
		choice('gsheets', 'Read, write, and format spreadsheets.'),
		choice('gmail', 'Search, read, draft, and send emails in Gmail.'),
		row('heading', 'Design, Creative & Media'),
		choice('figma', 'Turn Figma designs into production code, map components with Code Connect.'),
		choice('⋯ 8 more — enter to show'),
	],
	tabs: [
		{ current: false, label: 'Installed (1)' },
		{ current: true, label: 'Discover (168)' },
	],
	window: { first: 1, last: 22, total: 66 },
});

const REVIEWS = agentPage('Action required (2 left)', {
	actions: takes('y=Approve*', 'n=Reject*', 'shift+a=Approve all', 'p=Preview*'),
	rows: [
		choice('□ new rounding_plan.md', 'open · approve reject'),
		choice('□ new coupon_notes.md', 'open · approve reject'),
		choice('✓ approved cart_overview.md'),
	],
});

const HOOK = agentPage('Add new hook', {
	actions: takes('tab=Switch field', 'enter=Confirm'),
	field: { fillable: true, hint: 'Command', search: false, text: 'npm run lint' },
	rows: texts(
		'Event: PreToolUse — Before tool execution',
		'Matcher: Bash',
		'',
		'Name:',
		'  lint first',
		'',
		'Timeout (seconds):',
		'  default: 30',
		'',
		'⚠ Hooks run shell commands with your full permissions.',
	),
});

const TASK = agentPage('Task Details', {
	rows: texts(
		'Command: npm run dev',
		'Status:  ● running',
		'Type:    Agent',
		'Started: 2026-12-21 16:53:10',
		'',
		'Output',
		'',
		'  VITE v7.2.4  ready in 312 ms',
		'',
		'  ➜  Local:   http://localhost:5173/',
		'  ➜  Network: use --host to expose',
	),
});

const CONVERSATIONS = agentPage('Conversations', {
	actions: takes('enter=Select*', 'f4=Delete*'),
	field: { fillable: true, hint: null, search: true, text: '' },
	rows: [
		choice('Round the cart total after tax', '12 steps · 5m ago'),
		choice('Explain the coupon rules', '4 steps · 2h ago'),
		choice('Plan the checkout tests', '31 steps · yesterday'),
	],
	tabs: [
		{ current: true, label: 'CLI' },
		{ current: false, label: 'Other' },
	],
});

const SIGN_IN = agentPage('Welcome to the Antigravity CLI. You are currently not signed in.', {
	actions: takes('enter=Select*'),
	closable: false,
	rows: [
		row('heading', 'Select login method:'),
		choice('1. Continue with Google'),
		choice('2. Use enterprise SSO'),
	],
});

const FILE_CHANGES = agentPage('cart/totals.ts', {
	note: '+2 -1 · change 1/1 · file 1/2',
	rows: texts(
		'  11     export function cartTotal(lines: readonly Line[]): number {',
		'  12       const net = sumLines(lines);',
		'> 13  -    return round(net) * TAX;',
		'  13  +    const total = net * TAX;',
		'  14  +    return round(total);',
		'  15     }',
	),
});

function isAt(rows: readonly AgentPageRow[], index: number, at: AgentPageChoice): boolean {
	const same = (one: AgentPageRow | undefined): boolean =>
		one?.kind === 'choice' && one.text === at.text;
	return same(rows[index]) && rows.slice(0, index).filter(same).length === at.above;
}

/** `page` with its mark on the choice `at`, asking whether to delete it. */
function deleting(page: AgentPage, at: AgentPageChoice): AgentPage {
	return {
		...page,
		ask: { about: at.text, no: 'n', question: 'Delete?', yes: 'y' },
		rows: page.rows.map((one, index) => ({ ...one, marked: isAt(page.rows, index, at) })),
	};
}

/** `page` once its question is answered. */
function answered(page: AgentPage, key: string): AgentPage {
	const rows = key === page.ask?.yes ? page.rows.filter(({ marked }) => !marked) : page.rows;
	return { ...page, ask: null, rows };
}

/** `page` once a choice of it was pressed: a setting opens to its values, and takes the one pressed. */
function pressed(page: AgentPage, at: AgentPageChoice): AgentPage {
	const index = page.rows.findIndex((_, one) => isAt(page.rows, one, at));
	const target = page.rows[index];
	if (target === undefined) return page;
	const closed = page.rows.filter(({ nested }) => !nested);
	if (target.nested) {
		const owner = page.rows
			.slice(0, index)
			.filter(({ nested }) => !nested)
			.at(-1);
		const value = target.text.replace(/ \(current\)$/u, '');
		return { ...page, rows: closed.map((one) => (one === owner ? { ...one, value } : one)) };
	}
	const marked = closed.map((one) => ({
		...one,
		marked: one.kind === 'choice' && one.text === at.text,
	}));
	const values = page.title === 'Settings' ? (VALUES.get(at.text) ?? ['on', 'off']) : [];
	const place = marked.findIndex((one) => one.marked) + 1;
	const offered = values.map((value) =>
		choice(value === target.value ? `${value} (current)` : value, null, { nested: true }),
	);
	return { ...page, rows: [...marked.slice(0, place), ...offered, ...marked.slice(place)] };
}

function stepped(page: AgentPage, step: AgentPageStep): AgentPage | null {
	switch (step.kind) {
		case 'close':
			return null;
		case 'fill':
			return page.field === null ? page : { ...page, field: { ...page.field, text: step.text } };
		case 'tab':
			return {
				...page,
				tabs: page.tabs.map(({ label }) => ({ current: label === step.tab, label })),
			};
		case 'press':
			if (page.ask !== null) return answered(page, step.key);
			if (step.row !== null && step.key === 'f4') return deleting(page, step.row);
			if (step.row !== null) return pressed(page, step.row);
			return step.key === 'back'
				? { ...page, rows: page.rows.filter(({ nested }) => !nested) }
				: page;
	}
}

/** Does what the person does on the page that shows, once a moment has passed. */
function onPage(stage: ScenarioStage): ConversationActions['actOnPage'] {
	return (step): Promise<ConversationActionResult> =>
		stage.reply(STEP_MS, DONE).then((result) => {
			stage.update((snapshot) => ({
				...snapshot,
				agentPage: snapshot.agentPage ? stepped(snapshot.agentPage, step) : null,
				agentScreenUnread: false,
			}));
			return result;
		});
}

function pageScenario(
	id: string,
	title: MessageDescriptor,
	page: AgentPage | null,
): PreviewScenario {
	return {
		area: 'agent-page',
		id,
		start: (stage) => ({
			actions: { actOnPage: onPage(stage) },
			snapshot: scenarioSnapshot(
				cartConversation(id, stage, { source: 'antigravity' }),
				scenarioActivity('idle', null),
				{
					agentPage: page,
					agentScreenUnread: page === null,
					autoAllow: 'off',
					capabilities: CAPABLE,
					controls: antigravityControls('default', {}),
				},
			),
		}),
		title,
	};
}

/**
 * Scenarios of the pages Antigravity CLI opens in its input box's place, as it writes them, and of a
 * screen of its own that nothing reads.
 */
export const agentPageScenarios: readonly PreviewScenario[] = [
	pageScenario('page-settings', messages.scenarioPageSettings, SETTINGS),
	pageScenario('page-plugins', messages.scenarioPagePlugins, PLUGINS),
	pageScenario('page-reviews', messages.scenarioPageReviews, REVIEWS),
	pageScenario('page-form', messages.scenarioPageForm, HOOK),
	pageScenario('page-task', messages.scenarioPageTask, TASK),
	pageScenario('page-changes', messages.scenarioPageChanges, FILE_CHANGES),
	pageScenario('page-ask', messages.scenarioPageAsk, CONVERSATIONS),
	pageScenario('page-sign-in', messages.scenarioPageSignIn, SIGN_IN),
	pageScenario('page-unread', messages.scenarioPageUnread, null),
];
