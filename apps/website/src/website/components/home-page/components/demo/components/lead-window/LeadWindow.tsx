import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import {
	DesktopConversation,
	type DesktopConversationEntry,
} from '../../../../../desktop-conversation/DesktopConversation';
import { elapsedText } from '../../../../../desktop-conversation/elapsedText';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import type { DesktopRailProject } from '../../../../../desktop-rail/DesktopRail';
import type { ListedProject } from '../../../../../desktop-project-list/DesktopProjectList';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopSplit } from '../../../../../desktop-split/DesktopSplit';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	CLAUDE_WORKING,
	claudeBanner,
	claudeComposer,
	codexBanner,
	codexComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	codexBlock,
	CURSOR,
	cyan,
	dim,
	during,
	green,
	inputRow,
	red,
	row,
	spinner,
	textRow,
	toned,
	typed,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';

// Claude Code gets a job in two parts and gives each to another Agent, then puts their work together.
// Antigravity CLI shows as a conversation, as it does in the product, and the others in their terminals.
// Titles, and what the Agents say and are told, are English in every page language.
const FOLDER = '~/code/shop-worktrees/feat-passkeys';
const ASK = 'Give the page to Antigravity, the API to Codex.';

/** The story of the first demo. */
const STORY = tellStory(
	{
		typing: 500,
		typed: 1300,
		sent: 300,
		callPage: 500,
		page: 500,
		callApi: 600,
		api: 500,
		both: 500,
		first: 500,
		second: 700,
		tests: 700,
		third: 700,
		wait: 700,
		pageDone: 1100,
		apiDone: 1000,
		check: 500,
		done: 1300,
	},
	{ still: 'third', rest: 2600 },
);
const { cue, clock: counting, track, typing } = STORY;

const LEAD_ROWS: readonly TerminalRow[] = [
	...claudeBanner(FOLDER),
	inputRow`${dim('❯')} Plan passkey login for the shop.`,
	BLANK,
	textRow('⏺ It splits into two parts that can go at once:'),
	textRow('  1. The sign-in page with a passkey button'),
	textRow('  2. The API that stores and checks passkeys'),
	BLANK,
	row`${toned('claude', '✻')} ${dim('Brewed for 41s · done 9:41 AM')}`,
	BLANK,
	...during(cue('sent'), [inputRow`${dim('❯')} ${ASK}`, BLANK]),
	...during(cue('callPage', 'callApi'), [
		row`${dim('⏺')} Running ${bold('1')} shell command…`,
		textRow(dim('  ⎿  $ orchbee agent start agy --split right')),
		textRow(dim('     --task "Build the sign-in page"')),
		BLANK,
	]),
	...during(cue('callApi', 'both'), [
		row`${dim('⏺')} Running ${bold('2')} shell commands…`,
		textRow(dim('  ⎿  $ orchbee agent start codex --panel panel:0x5')),
		textRow(dim('     --split down --task "Write the passkey API"')),
		BLANK,
	]),
	...during(cue('both'), [
		textRow(dim('  Ran 2 shell commands')),
		BLANK,
		textRow("⏺ Both are at work. I'll write the tests meanwhile."),
		BLANK,
	]),
	...during(cue('tests', 'wait'), [row`${dim('⏺')} Editing ${bold('1')} file +96…`, BLANK]),
	...during(cue('wait', 'check'), [
		row`${dim('⏺')} Edited ${bold('1')} file +96, running ${bold('1')} shell command…`,
		textRow(dim('  ⎿  $ orchbee agent wait agy codex')),
		BLANK,
	]),
	...during(cue('check', 'done'), [
		row`${dim('⏺')} Edited ${bold('1')} file +96, running ${bold('2')} shell commands…`,
		textRow(dim('  ⎿  $ pnpm test')),
		BLANK,
	]),
	...during(cue('done'), [
		textRow(dim('  Edited 1 file +96, ran 2 shell commands')),
		BLANK,
		row`⏺ ${bold('Passkey login works: all 214 tests pass.')}`,
		BLANK,
		row`${toned('claude', '✻')} ${dim('Cooked for 4m 12s · done 9:46 AM')}`,
	]),
	...during(cue('sent', 'done'), [
		row`${spinner('claude')} ${toned('claude', 'Cogitating…')} ${dim('(')}${clock(counting('sent', 'done', 252))}${dim(' · thinking)')}`,
	]),
];

const LEAD_COMPOSER: readonly TerminalRow[] = claudeComposer(
	[
		...during(cue('start', 'sent'), [row`❯ ${typed(ASK, typing('typing', 'typed'))}${CURSOR}`]),
		...during(cue('sent'), [CLAUDE_INPUT]),
	],
	[
		...during(cue('start', 'sent'), [CLAUDE_READY]),
		...during(cue('sent', 'done'), [CLAUDE_WORKING]),
		...during(cue('done'), [CLAUDE_READY]),
	],
);

// The steps of the Agent at the page, and how long they take together, in seconds.
const READ = { read: 'SignIn.tsx' };
const EDITED = { edited: 'SignIn.tsx', added: 12, removed: 3 };
const CREATED = { created: 'PasskeyButton.tsx', added: 41, removed: 0 };
const TESTED = { ran: 'Run the sign-in tests' };
const PAGE_SECONDS = 154;

const PAGE_ENTRIES: readonly DesktopConversationEntry[] = [
	{ said: 'Build the sign-in page' },
	{ ...READ, cue: cue('first', 'pageDone') },
	{ ...EDITED, cue: cue('second', 'pageDone') },
	{ ...CREATED, cue: cue('third', 'pageDone') },
	{ ...TESTED, cue: cue(['wait', 300], 'pageDone') },
	{
		works: [
			{ at: 'thinking', cue: cue('page', 'both') },
			{ at: READ, cue: cue('both', 'first') },
			{ at: EDITED, cue: cue('first', 'second') },
			{ at: CREATED, cue: cue('second', 'third') },
			{ at: TESTED, cue: cue('third', ['wait', 300]) },
			{ at: 'thinking', cue: cue(['wait', 300], 'pageDone') },
		],
		// The product tells the time from the third second on.
		clock: counting('page', 'pageDone', PAGE_SECONDS - 3, 3, elapsedText),
		cue: cue('page', 'pageDone'),
	},
	{ worked: PAGE_SECONDS, cue: cue('pageDone') },
	{
		answered: ['The sign-in page has a passkey button. 38 tests pass.'],
		cue: cue('pageDone'),
	},
	{
		changed: [
			{ type: 'react', name: 'SignIn.tsx', folder: 'app/sign-in', added: 12, removed: 3 },
			{
				type: 'react',
				name: 'PasskeyButton.tsx',
				folder: 'app/sign-in',
				created: true,
				added: 41,
				removed: 0,
			},
		],
		added: 53,
		removed: 3,
		cue: cue('pageDone'),
	},
];

const DIFF = [
	'export async function verifyPasskey(',
	'  credential: PasskeyCredential,',
	'): Promise<Session> {',
] as const;

const API_ROWS: readonly TerminalRow[] = [
	...codexBanner(FOLDER),
	...codexBlock(row`${dim('›')} Write the passkey API`),
	BLANK,
	...during(cue(['both', 700]), [
		row`${green('•')} ${bold('Explored')}`,
		row`${dim('  └ ')}${cyan('Read')} auth.ts, schema.prisma`,
		BLANK,
	]),
	...during(cue(['tests', 200]), [
		row`${green('•')} ${bold('Edited')} passkey.ts (${green('+148')} ${red('-0')})`,
		...DIFF.map((line, index) => row`${dim(`    ${String(12 + index)} `)}${green(`+${line}`)}`),
		BLANK,
	]),
	...during(cue(['pageDone', 200]), [
		row`${green('•')} ${bold('Ran')} pnpm test passkey`,
		textRow(dim('  └ 62 tests pass')),
		BLANK,
	]),
	...during(cue('apiDone'), [textRow('• The passkey API is ready. 62 tests pass.'), BLANK]),
	...during(cue('api', 'apiDone'), [
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('api', 'apiDone', 164))}${dim(' • esc to interrupt)')}`,
		BLANK,
	]),
	...codexComposer(FOLDER),
];

const LEAD_STATE = track('idle', ['sent', 'working'], ['done', 'done']);
const PAGE_STATE = track('working', ['pageDone', 'done']);
const API_STATE = track('working', ['apiDone', 'done']);

const PROJECTS: readonly (ListedProject & DesktopRailProject)[] = [
	{
		name: 'shop',
		color: 'indigo',
		workspaces: [
			{
				name: 'passkeys',
				color: 'violet',
				branch: 'feat/passkeys',
				selected: true,
				agents: [
					{
						title: 'Add passkey login',
						state: LEAD_STATE,
						current: true,
					},
					{
						title: 'Build the sign-in page',
						state: PAGE_STATE,
						cue: cue('page'),
					},
					{
						title: 'Write the passkey API',
						state: API_STATE,
						cue: cue('api'),
					},
				],
			},
			{
				name: 'checkout',
				color: 'blue',
				branch: 'fix/totals',
				agents: [{ title: 'Fix rounding in totals', state: 'working' }],
			},
		],
	},
	{
		name: 'mobile app',
		color: 'teal',
		workspaces: [
			{
				name: 'offline',
				color: 'teal',
				branch: 'feat/offline',
				agents: [
					{ title: 'Sync notes offline', state: 'working' },
					{ title: 'Measure the cold start', state: 'done' },
				],
			},
		],
	},
	{
		name: 'docs',
		color: 'purple',
		workspaces: [
			{
				name: 'quick-start',
				color: 'purple',
				branch: 'shorter-start',
				agents: [{ title: 'Rewrite the quick start', state: 'done' }],
			},
		],
	},
];

/**
 * The first demo: the desktop application with Claude Code at a job, the Panels of the two Agents it
 * starts opening beside it, one as a conversation, and all three with their states in the Sidebar. It is
 * a picture labelled by `label`.
 */
export function LeadWindow({ label, hidden }: { label: string; hidden: boolean }): ReactElement {
	return (
		<Figure story={STORY} hidden={hidden}>
			<DesktopWindow
				label={label}
				size='wide'
				column={track(
					'main',
					[['page', -100], 'half'],
					[['third', 300], 'sidebar'],
					[['done', -200], 'main'],
				)}
				projects={PROJECTS}
				sidebar={<DesktopSidebar projects={PROJECTS} />}
			>
				<DesktopArea
					strip={
						<DesktopTabStrip
							tabs={[
								{ title: 'Add passkey login', state: LEAD_STATE, active: true },
								{ title: 'pnpm dev', active: false },
							]}
						/>
					}
				>
					<DesktopSplit>
						<DesktopPanel
							title='Add passkey login'
							state={LEAD_STATE}
							focus
							rows={LEAD_ROWS}
							pinned={LEAD_COMPOSER}
						/>
						<DesktopSplit way='down' cue={cue('page')}>
							<DesktopPanel title='Build the sign-in page' state={PAGE_STATE} view='conversation'>
								<DesktopConversation
									entries={PAGE_ENTRIES}
									writes={{ state: PAGE_STATE, context: 0.12, contextCue: cue('both') }}
								/>
							</DesktopPanel>
							<DesktopPanel
								title='Write the passkey API'
								state={API_STATE}
								rows={API_ROWS}
								cue={cue('api')}
							/>
						</DesktopSplit>
					</DesktopSplit>
				</DesktopArea>
			</DesktopWindow>
		</Figure>
	);
}
