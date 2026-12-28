import {
	agentConversationPreviewMessages as messages,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentConversation,
	AgentPage,
	AgentPageAction,
	AgentPageChoice,
	AgentPageRow,
	AgentPageStep,
	ConversationFileChange,
	ConversationToolStep,
} from '../agent-conversation-model';
import {
	listedPoint,
	pointAt,
	rewindTo,
	rewound,
	type RewindPoint,
} from '../agent-conversation-policy';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationSnapshot,
	UnreadAgentScreen,
} from '../agent-conversation-view';
import { scenarioStop } from './composer-scenario-agent';
import { CAPABLE, antigravityControls, cartConversation } from './composer-scenario-data';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import { commandStep, scenarioStep } from './request-scenario-kit';
import { DONE, scenarioActivity, scenarioSnapshot } from './scenario-builders';
import { LONG_UNREAD_SCREEN, SHORT_UNREAD_SCREEN } from './unread-screen-scenario-data';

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
		form: [],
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
		choice('✓ gdocs', 'Read, draft, and edit docs.'),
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

const FOLDER = agentPage('Plugins', {
	actions: takes('enter=Install Plugin', 'tab=Complete Path'),
	field: {
		fillable: true,
		hint: 'Install from local directory',
		search: false,
		text: '~/code/cart',
	},
	note: 'Error: directory "~/code/cart" does not contain a valid plugin',
});

const HOOKS = agentPage('Plugins', {
	actions: takes('enter=Install'),
	rows: texts(
		'Review hooks before installing cart-checks',
		'⚠ Hooks run local commands automatically during agent lifecycle events with access to conversation context.',
		'',
		'• Before tool execution (PreToolUse)',
		'  Tools: run_command|write_file',
		'  node scripts/check.mjs --strict',
		'',
		'• Before tool execution (PreToolUse)',
		'  echo "about to run a tool"',
		'',
		'• After tool execution (PostToolUse)',
		'  Tools: edit_file',
		'  npx prettier --write "$FILE"',
		'  npx eslint --fix "$FILE"',
	),
});

const SETUP = agentPage('Configure cart-notes', {
	actions: takes('ctrl+s=Save & Continue'),
	form: [
		{
			about: 'The full address of your notes, with https:// in front.',
			cut: false,
			label: 'Notes address',
			required: true,
			text: '',
		},
		{
			about: 'Made under Settings, Access tokens.',
			cut: true,
			label: 'Notes API token',
			required: true,
			text: 'notes_pat_11AB0XT5Q0',
		},
	],
	note: 'MCP server 1 of 2',
	rows: texts(
		'The cart-notes_notes MCP server requires configuration parameters before it can be started.',
	),
});

const SWITCHING = agentPage('Projects', {
	closable: false,
	rows: texts('Switching to cart...'),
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
		choice('Plan the checkout tests', '31 steps · 1d ago'),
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

/** An address to sign in on, broken where Antigravity CLI's screen ends as it draws one. */
const SIGN_IN_ADDRESS =
	'https://accounts.example.com/o/oauth2/v2/auth?access_type=offline&client_id=1071006060591-sample.apps.example.com&code_challenge=uXFXH3mM3nV8h7mP3dQ0kq1uYx9sG4eZ5tR2wB6cJ0a&code_challenge_method=S256&redirect_uri=https%3A%2F%2Fexample.com%2Foauth-callback&state=wq1X'.match(
		/.{1,80}/gu,
	) ?? [];

const SIGN_IN_CODE = agentPage('Welcome to the Antigravity CLI. You are currently not signed in.', {
	actions: takes('enter=Submit'),
	field: {
		fillable: true,
		hint: 'Then paste the authorization code from the page',
		search: false,
		text: '',
	},
	rows: texts(' Waiting for you to sign in in your browser...', '', ...SIGN_IN_ADDRESS),
});

const SIGN_IN_FAILED = agentPage('Google sign-in was canceled or access was denied', {
	actions: takes('enter=Retry'),
});

const FIRST_RUN = agentPage('Welcome to Antigravity CLI!', {
	actions: takes('enter=Confirm*'),
	closable: false,
	rows: [
		...texts('Choose your color scheme:', ''),
		choice('terminal'),
		choice('light'),
		choice('dark'),
		...texts('', 'Migration options:', ''),
		choice('Import extensions from Gemini CLI (2 found: notes, lint-rules)', null, {
			checked: false,
		}),
		row('button', 'Next'),
	],
});

const TERMS = agentPage('Terms of Service & Data Use', {
	actions: takes('enter=Toggle*'),
	closable: false,
	rows: [
		...texts(
			'AI coding agents are known to have certain security risks, including autonomous code execution, data exfiltration, prompt injection and supply chain risks.',
			'Ensure that you monitor and verify all actions taken by the agent.',
			'',
		),
		choice('Yes, I agree to help improve Antigravity CLI by allowing', null, { checked: true }),
		row('detail', 'Google to collect and use my Interactions data,'),
		row('detail', 'subject to the Google Antigravity CLI Terms of Service'),
		row('detail', 'and Google Privacy Policy. I understand I can'),
		row('detail', 'choose to opt out later whenever I want via my'),
		row('detail', 'settings.'),
		...texts(
			'',
			'      Links:',
			'      - Terms of Service: https://antigravity.google/terms',
			'      - Privacy Policy: https://policies.google.com/privacy',
		),
		row('button', 'Previous'),
		row('button', 'Done'),
	],
});

/** The page each button of the first run's pages leads to; null for the last one. */
const LEADS_TO: ReadonlyMap<string, AgentPage | null> = new Map([
	['Done', null],
	['Next', TERMS],
	['Previous', FIRST_RUN],
]);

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

const REWIND = agentPage('Rewind Conversation', {
	actions: takes('enter=Select*'),
	rows: [
		choice('Find why the cart total is off by a cent.'),
		row('detail', '(24m ago)'),
		choice('Add a test for the rounding.'),
		row('detail', '(9m ago) · 2 files changed +31 -2'),
		choice('(current)'),
	],
});

function changed(
	path: string,
	change: ConversationFileChange['change'],
	added: number,
	removed: number,
): ConversationToolStep {
	return scenarioStep({
		action: change === 'created' ? 'create' : 'edit',
		changes: [{ added, change, diff: null, movedTo: null, path, removed }],
		id: `change-${path}`,
		status: 'succeeded',
		subject: path,
		toolName: change === 'created' ? 'write_file' : 'edit_file',
	});
}

/** The conversation of the scenarios, whose second turn changed files and ran a command. */
function pageConversation(id: string, stage: ScenarioStage): AgentConversation {
	return cartConversation(id, stage, {
		extra: [
			changed('cart/totals.test.ts', 'created', 28, 0),
			changed('cart/totals.ts', 'edited', 3, 2),
			commandStep('run-tests', stage.now() - 8.5 * 60_000, 'npm test -- cart', 'succeeded'),
		],
		source: 'antigravity',
	});
}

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

/**
 * `page` once a choice of it was pressed: one that is on or off changes, and a setting opens to its
 * values, and takes the one pressed.
 */
function pressed(page: AgentPage, at: AgentPageChoice): AgentPage {
	const index = page.rows.findIndex((_, one) => isAt(page.rows, one, at));
	const target = page.rows[index];
	if (target === undefined) return page;
	if (target.checked !== null) {
		const { checked } = target;
		const rows = page.rows.map((one) => (one === target ? { ...one, checked: !checked } : one));
		return { ...page, rows };
	}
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
		case 'go-back':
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
			if (step.row !== null && LEADS_TO.has(step.row.text)) {
				return LEADS_TO.get(step.row.text) ?? null;
			}
			if (step.row !== null) return pressed(page, step.row);
			return step.key === 'back'
				? { ...page, rows: page.rows.filter(({ nested }) => !nested) }
				: page;
	}
}

/** The conversation gone back to `point`, whose words are in the Agent's input box. */
function wentBack(
	snapshot: ConversationSnapshot,
	point: RewindPoint,
	stage: ScenarioStage,
): ConversationSnapshot {
	const rewind = rewindTo(snapshot.conversation, point, stage.now());
	if (rewind === null) return snapshot;
	return {
		...snapshot,
		agentDraft: point.message === null ? null : { text: point.kept },
		agentPage: null,
		conversation: rewound(snapshot.conversation, [rewind]),
	};
}

/** Goes back to before one of the person's messages, once a moment has passed. */
function goBackTo(stage: ScenarioStage): ConversationActions['goBackTo'] {
	return (messageId): Promise<ConversationActionResult> =>
		stage.reply(STEP_MS, DONE).then((result) => {
			stage.update((snapshot) => {
				const point = pointAt(snapshot.conversation, messageId);
				return point === null ? snapshot : wentBack(snapshot, point, stage);
			});
			return result;
		});
}

/** Does what the person does on the page that shows, once a moment has passed. */
function onPage(stage: ScenarioStage): ConversationActions['actOnPage'] {
	return (step): Promise<ConversationActionResult> =>
		stage.reply(STEP_MS, DONE).then((result) => {
			stage.update((snapshot) => {
				const { agentPage: page, conversation } = snapshot;
				const picks = step.kind === 'go-back' || (step.kind === 'press' && step.key === 'enter');
				const chosen = picks ? step.row : null;
				const point =
					page?.title === REWIND.title && chosen !== null
						? listedPoint(conversation, page, chosen)
						: null;
				if (point !== null) return wentBack(snapshot, point, stage);
				return { ...snapshot, agentPage: page ? stepped(page, step) : null };
			});
			return result;
		});
}

function pageScenario(id: string, title: MessageDescriptor, shown: AgentPage): PreviewScenario {
	return {
		area: 'agent-page',
		id,
		start: (stage) => ({
			actions: { actOnPage: onPage(stage), goBackTo: goBackTo(stage) },
			snapshot: scenarioSnapshot(pageConversation(id, stage), scenarioActivity('idle', null), {
				agentPage: shown,
				autoAllow: 'off',
				capabilities: CAPABLE,
				controls: antigravityControls('default', {}),
			}),
		}),
		title,
	};
}

/** A screen that stands until the turn it holds up is stopped; closing it has no effect. */
function unreadScenario(
	id: string,
	title: MessageDescriptor,
	shown: UnreadAgentScreen,
	busy: boolean,
): PreviewScenario {
	return {
		area: 'agent-page',
		id,
		start: (stage) => {
			const stop = scenarioStop(stage, true);
			const activity = busy
				? scenarioActivity('working', stage.now() - 90_000)
				: scenarioActivity('idle', null);
			return {
				actions: {
					actOnPage: () => stage.reply(STEP_MS, { kind: 'unconfirmed' }),
					stop: () =>
						stop().then((result) => {
							stage.update((snapshot) => ({ ...snapshot, agentScreenUnread: null }));
							return result;
						}),
				},
				snapshot: scenarioSnapshot(
					cartConversation(id, stage, { busy, source: 'antigravity' }),
					activity,
					{
						agentScreenUnread: shown,
						autoAllow: 'off',
						capabilities: CAPABLE,
						controls: antigravityControls('default', {}),
					},
				),
			};
		},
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
	pageScenario('page-folder', messages.scenarioPageFolder, FOLDER),
	pageScenario('page-hooks', messages.scenarioPageHooks, HOOKS),
	pageScenario('page-setup', messages.scenarioPageSetup, SETUP),
	pageScenario('page-busy', messages.scenarioPageBusy, SWITCHING),
	pageScenario('page-reviews', messages.scenarioPageReviews, REVIEWS),
	pageScenario('page-form', messages.scenarioPageForm, HOOK),
	pageScenario('page-task', messages.scenarioPageTask, TASK),
	pageScenario('page-changes', messages.scenarioPageChanges, FILE_CHANGES),
	pageScenario('page-ask', messages.scenarioPageAsk, CONVERSATIONS),
	pageScenario('page-rewind', messages.scenarioPageRewind, REWIND),
	pageScenario('page-sign-in', messages.scenarioPageSignIn, SIGN_IN),
	pageScenario('page-sign-in-code', messages.scenarioPageSignInCode, SIGN_IN_CODE),
	pageScenario('page-sign-in-failed', messages.scenarioPageSignInFailed, SIGN_IN_FAILED),
	pageScenario('page-first-run', messages.scenarioPageFirstRun, FIRST_RUN),
	pageScenario('page-terms', messages.scenarioPageTerms, TERMS),
	unreadScenario(
		'page-unread',
		messages.scenarioPageUnread,
		{ kind: 'screen', shown: LONG_UNREAD_SCREEN },
		false,
	),
	unreadScenario(
		'page-unread-working',
		messages.scenarioPageUnreadWorking,
		{ kind: 'screen', shown: SHORT_UNREAD_SCREEN },
		true,
	),
	unreadScenario(
		'page-unread-request',
		messages.scenarioPageUnreadRequest,
		{ kind: 'request' },
		false,
	),
];
