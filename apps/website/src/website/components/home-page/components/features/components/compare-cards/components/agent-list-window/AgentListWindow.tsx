import type { ReactElement, ReactNode } from 'react';

import { DesktopPanel } from '../../../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../../../desktop-window/DesktopWindow';
import { cueOf } from '../../../../../../../figure/figure-attributes';
import type { Cue } from '../../../../../../../figure/tellStory';
import { Pointer } from '../../../../../../../pointer/Pointer';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	CLAUDE_WORKING,
	claudeBanner,
	claudeComposer,
	codexAsks,
	codexBanner,
	codexComposer,
} from '../../../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	codexBlock,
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
	type TerminalRow,
} from '../../../../../../../terminal-text/terminal-row';
import { SIGHT } from '../../compare-story';
import styles from './AgentListWindow.module.css';

const { at, cue, clock: counting, track } = SIGHT;

// Ten Agents at a shop's code. One after the other turns yellow or green, and the person goes straight
// to it. Titles and terminal contents are English in every page language.

const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'search',
		branch: 'faster-search',
		selected: track('off', ['opens', 'on'], ['opensAgain', 'off']),
		agents: [
			{ title: 'Index product tags', provider: 'Grok', state: 'working' },
			{
				title: 'Speed up search',
				provider: 'Codex',
				state: track('working', ['asks', 'attention'], ['answered', 'working']),
				unread: cue('asks', 'opens'),
				current: track('off', ['opens', 'on'], ['opensAgain', 'off']),
				place: 'search-agent',
			},
			{ title: 'Write search tests', provider: 'OpenCode', state: 'working' },
		],
	},
	{
		name: 'passkeys',
		branch: 'feat/passkeys',
		selected: track('on', ['opens', 'off'], ['opensAgain', 'on']),
		agents: [
			{
				title: 'Add passkey login',
				provider: 'Claude Code',
				state: track('working', ['finishes', 'done']),
				unread: cue('finishes', 'seen'),
				current: track('on', ['opens', 'off'], ['seen', 'on']),
				place: 'login-agent',
			},
			{
				title: 'Write the passkey API',
				provider: 'Codex',
				state: track('working', ['asksAgain', 'attention'], ['answeredAgain', 'working']),
				unread: cue('asksAgain', 'opensAgain'),
				current: track('off', ['opensAgain', 'on'], ['seen', 'off']),
				place: 'api-agent',
			},
			{ title: 'Build the sign-in page', provider: 'OpenCode', state: 'working' },
		],
	},
	{
		name: 'checkout',
		branch: 'fix/totals',
		agents: [{ title: 'Fix rounding in totals', provider: 'Antigravity CLI', state: 'done' }],
	},
	{
		name: 'docs',
		branch: 'quick-start',
		agents: [{ title: 'Rewrite the quick start', provider: 'Claude Code', state: 'done' }],
	},
	{
		name: 'deps',
		branch: 'update-deps',
		agents: [{ title: 'Update dependencies', provider: 'Codex', state: 'working' }],
	},
	{
		name: 'photos',
		branch: 'smaller-photos',
		agents: [{ title: 'Compress product photos', provider: 'Pi', state: 'working' }],
	},
];

const LOGIN_ROWS: readonly TerminalRow[] = [
	...claudeBanner('~/code/shop-worktrees/feat-passkeys'),
	inputRow`${dim('❯')} Add passkey login.`,
	BLANK,
	textRow('⏺ The API is in place. Next is the button.'),
	BLANK,
	...during(cue('start', 'finishes'), [
		row`${dim('⏺')} Editing ${bold('1')} file +64…`,
		BLANK,
		row`${spinner('claude')} ${toned('claude', 'Brewing…')} ${dim('(')}${clock(counting('start', 'opens', 3, 192))}${dim(')')}`,
	]),
	...during(cue('finishes'), [
		textRow(dim('  Edited 1 file +96, ran 1 command')),
		BLANK,
		row`⏺ ${bold('Passkey login works.')}`,
		textRow('  All 214 tests pass.'),
		BLANK,
		row`${toned('claude', '✻')} ${dim('Brewed for 5m 08s')}`,
	]),
];

const SEARCH_ROWS: readonly TerminalRow[] = [
	...codexBanner('~/code/shop-worktrees/faster-search'),
	...codexBlock(row`${dim('›')} Speed up search.`),
	BLANK,
	row`${green('•')} ${bold('Explored')}`,
	row`${dim('  └ ')}${cyan('Read')} search.ts, index.ts`,
	BLANK,
	...during(cue('start', 'answered'), codexAsks('pnpm add minisearch')),
	...during(cue('answered'), [
		row`${green('•')} ${bold('Ran')} pnpm add minisearch`,
		BLANK,
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('answered', 'opensAgain', 3, 43))}${dim(' • esc to interrupt)')}`,
		BLANK,
		...codexComposer('~/code/shop-worktrees/faster-search'),
	]),
];

const API_ROWS: readonly TerminalRow[] = [
	...codexBanner('~/code/shop-worktrees/faster-search'),
	...codexBlock(row`${dim('›')} Write the passkey API.`),
	BLANK,
	row`${green('•')} ${bold('Edited')} passkey.ts (${green('+148')} ${red('-0')})`,
	BLANK,
	...during(cue('start', 'answeredAgain'), codexAsks('pnpm prisma migrate dev')),
	...during(cue('answeredAgain'), [
		row`${green('•')} ${bold('Ran')} pnpm prisma migrate dev`,
		BLANK,
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('answeredAgain', 'seen', 3, 88))}${dim(' • esc to interrupt)')}`,
		BLANK,
		...codexComposer('~/code/shop-worktrees/faster-search'),
	]),
];

/** What the main area shows during `during`. */
function Shown({ during: shown, children }: { during: Cue; children: ReactNode }): ReactElement {
	return (
		<div className={styles['shown']} data-cut='' data-cue={cueOf(shown)}>
			{children}
		</div>
	);
}

/** Claude Code's Panel, which the person starts at and comes back to. */
function Login({ from }: { from: 'start' | 'seen' }): ReactElement {
	const done = from === 'seen';
	return (
		<>
			<DesktopTabStrip
				tabs={[{ title: 'Add passkey login', state: done ? 'done' : 'working', active: true }]}
			/>
			<DesktopPanel
				title='Add passkey login'
				state={done ? 'done' : 'working'}
				focus
				alone
				rows={LOGIN_ROWS}
				pinned={claudeComposer([CLAUDE_INPUT], [done ? CLAUDE_READY : CLAUDE_WORKING])}
			/>
		</>
	);
}

/** The desktop application with ten Agents in its Sidebar: each time one needs the person or has
 * finished, its color says so, and they go straight to it. It is a picture labelled by `label`. */
export function AgentListWindow({ label }: { label: string }): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='band'
			sidebar={<DesktopSidebar project='shop' workspaces={WORKSPACES} />}
			pointer={
				<Pointer
					rest='list-rest'
					places={track(
						'away',
						[['goes', -300], 'list-rest'],
						['goes', 'search-agent'],
						[['opens', 700], 'list-rest'],
						['goesAgain', 'api-agent'],
						[['opensAgain', 700], 'list-rest'],
						['goesOn', 'login-agent'],
					)}
					presses={[at('press'), at('pressAgain'), at('pressOn')]}
					enters={[cue('enter', ['enter', 700]), cue('enterAgain', ['enterAgain', 700])]}
					near
				/>
			}
		>
			<Shown during={cue('start', 'opens')}>
				<Login from='start' />
			</Shown>
			<Shown during={cue('opens', 'opensAgain')}>
				<DesktopTabStrip
					tabs={[
						{
							title: 'Speed up search',
							state: track('attention', ['answered', 'working']),
							active: true,
						},
					]}
				/>
				<DesktopPanel title='Speed up search' state='attention' focus alone rows={SEARCH_ROWS} />
			</Shown>
			<Shown during={cue('opensAgain', 'seen')}>
				<DesktopTabStrip
					tabs={[
						{
							title: 'Write the passkey API',
							state: track('attention', ['answeredAgain', 'working']),
							active: true,
						},
					]}
				/>
				<DesktopPanel title='Write the passkey API' state='attention' focus alone rows={API_ROWS} />
			</Shown>
			<Shown during={cue('seen')}>
				<Login from='seen' />
			</Shown>
		</DesktopWindow>
	);
}
