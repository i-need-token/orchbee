import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import type { Changing } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import {
	CLAUDE_INPUT,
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
	row,
	spinner,
	textRow,
	toned,
	typed,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import { ProjectMenu } from './components/project-menu/ProjectMenu';
import { WorkspaceMenu } from './components/workspace-menu/WorkspaceMenu';
import { WorktreeForm } from './components/worktree-form/WorktreeForm';
import { WorktreeRemoval } from './components/worktree-removal/WorktreeRemoval';
import { BRANCH, FOLDERS, MERGED, MERGED_BRANCH, WORKTREES } from './worktrees-story';
import styles from './WorktreesWindow.module.css';

const { at, cue, clock: counting, track, typing } = WORKTREES;

const FOLDER = `${FOLDERS}${BRANCH}`;
const HERE = 'Add passkey login';
const JOB = 'Add refunds to orders';

const HERE_ROWS: readonly TerminalRow[] = [
	...claudeBanner(`${FOLDERS}passkeys`),
	inputRow`${dim('❯')} Add passkey login to the shop.`,
	BLANK,
	textRow('⏺ The button goes on the sign-in page, and the API stores one key for each device.'),
	BLANK,
	textRow(dim('  Edited 4 files +212 -18')),
	BLANK,
	row`${dim('⏺')} Running ${bold('1')} shell command…`,
	textRow('  ⎿  $ pnpm test passkey'),
	BLANK,
	row`${spinner('claude')} ${toned('claude', 'Brewing…')} ${dim('(')}${clock(counting('start', 'created', 8, 184))}${dim(')')}`,
];

const SHELL_ROWS: readonly TerminalRow[] = [
	row`${cyan('shop')} ${green(BRANCH)} ❯ ${typed(`codex "${JOB}"`, typing('starts', ['started', -150]))}${CURSOR}`,
];

const JOB_ROWS: readonly TerminalRow[] = [
	...codexBanner(FOLDER),
	...codexBlock(row`${dim('›')} ${JOB}`),
	BLANK,
	...during(cue(['started', 700]), [
		row`${green('•')} ${bold('Explored')}`,
		row`${dim('  └ ')}${cyan('Read')} orders.ts, payments.ts`,
		BLANK,
	]),
	...during(cue('choices'), [
		row`${green('•')} ${bold('Edited')} refunds.ts (${green('+64')})`,
		BLANK,
	]),
	row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('started', ['gone', 2000], 74))}${dim(' • esc to interrupt)')}`,
	BLANK,
	...codexComposer(FOLDER),
];

/** The shares of a checkout's files that are written or deleted, one after the other. */
const SHARES = [0.08, 0.27, 0.46, 0.63, 0.82, 0.96] as const;

/**
 * The desktop application with a Project whose Workspaces are worktrees: the person opens a new one
 * from the sidebar, and Codex starts in it; then they remove one that is merged, folder and branch. It
 * is a picture labelled by `label`.
 */
export function WorktreesWindow({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	/** A row's progress from `moment` on, with spaces that do not part the track's entries. */
	const progress = (moment: 'creates' | 'deletes'): Changing<string> => {
		const message =
			moment === 'creates'
				? workbenchMessages.worktreeCheckingOutFiles
				: workbenchMessages.worktreeDeletingFiles;
		const text = (share: number): string => t(message, { share }).replaceAll(' ', '\u00A0');
		const [first, ...later] = SHARES;
		return track(
			text(first),
			...later.map((share, step) => [[moment, (step + 1) * 190], text(share)] as const),
		);
	};
	const workspaces: readonly DesktopSidebarWorkspace[] = [
		{ name: 'shop', branch: 'main', agents: [] },
		{
			name: 'passkeys',
			branch: 'feat/passkeys',
			selected: track('on', ['created', 'off']),
			changes: [{ added: 212, removed: 18 }],
			agents: [
				{
					title: HERE,
					provider: 'Claude Code',
					state: 'working',
					current: track('on', ['created', 'off']),
				},
			],
		},
		{
			name: MERGED,
			branch: MERGED_BRANCH,
			under: track('off', [['turns', 450], 'on'], ['confirms', 'off']),
			place: 'merged',
			cue: cue('start', 'deletes'),
			agents: [{ title: 'Shrink the photos', provider: 'Antigravity CLI', state: 'done' }],
		},
		{
			name: MERGED,
			branch: MERGED_BRANCH,
			progress: progress('deletes'),
			cue: cue('deletes', 'gone'),
			instead: true,
			agents: [],
		},
		{
			name: BRANCH,
			branch: BRANCH,
			progress: progress('creates'),
			cue: cue('creates', 'created'),
			agents: [],
		},
		{
			name: BRANCH,
			branch: BRANCH,
			selected: true,
			cue: cue('created'),
			instead: true,
			changes: [{ added: 64, cue: cue(['choices', 400]) }],
			agents: [
				{
					title: JOB,
					provider: 'Codex',
					state: 'working',
					current: true,
					cue: cue('started'),
				},
			],
		},
	];
	return (
		<Figure story={WORKTREES}>
			<DesktopWindow
				label={label}
				size='fit'
				sidebar={
					<DesktopSidebar
						project='shop'
						projectTools={{
							under: track('off', [['goes', 450], 'on'], ['asks', 'off']),
							open: track('off', ['menu', 'on'], ['asks', 'off']),
							place: 'project-add',
						}}
						workspaces={workspaces}
					/>
				}
				over={
					<>
						<span className={styles['projectMenu']}>
							<ProjectMenu />
						</span>
						<span className={styles['workspaceMenu']}>
							<WorkspaceMenu />
						</span>
						<WorktreeForm />
						<WorktreeRemoval />
					</>
				}
				pointer={
					<Pointer
						near
						places={track(
							'away',
							[['goes', -500], 'rest'],
							['goes', 'project-add'],
							['leads', 'worktrees-menu'],
							['picks', 'new-worktree'],
							[['types', 100], 'create-worktree'],
							[['creates', 300], 'away'],
							[['turns', -400], 'rest'],
							['turns', 'merged'],
							['chooses', 'remove-worktree'],
							['reads', 'confirm-removal'],
							[['deletes', 300], 'away'],
						)}
						presses={[
							at('press'),
							at('picked'),
							at('agreed'),
							at('turned'),
							at('chosen'),
							at('agrees'),
						]}
					/>
				}
			>
				<DesktopTabStrip
					tabs={[
						{ title: HERE, state: 'working', active: true, cue: cue('start', 'created') },
						{ title: 'zsh', active: true, cue: cue('created', 'started') },
						{ title: JOB, state: 'working', active: true, cue: cue('started') },
					]}
				/>
				<div className={styles['views']}>
					<div className={styles['view']} data-cut='' data-cue={cueOf(cue('start', 'created'))}>
						<DesktopPanel
							title={HERE}
							state='working'
							focus
							alone
							rows={HERE_ROWS}
							pinned={claudeComposer([CLAUDE_INPUT], [CLAUDE_WORKING])}
						/>
					</div>
					<div className={styles['view']} data-cut='' data-cue={cueOf(cue('created', 'started'))}>
						<DesktopPanel title='zsh' focus alone rows={SHELL_ROWS} />
					</div>
					<div className={styles['view']} data-cut='' data-cue={cueOf(cue('started'))}>
						<DesktopPanel title={JOB} state='working' focus alone rows={JOB_ROWS} />
					</div>
				</div>
			</DesktopWindow>
		</Figure>
	);
}
