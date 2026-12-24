import type { ReactElement } from 'react';

import { DesktopDropBox } from '../../../../../desktop-drop-box/DesktopDropBox';
import { DesktopEditor } from '../../../../../desktop-editor/DesktopEditor';
import { DesktopFloatingOffer } from '../../../../../desktop-floating-offer/DesktopFloatingOffer';
import { DesktopPagePanel } from '../../../../../desktop-page-panel/DesktopPagePanel';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	CLAUDE_WORKING,
	claudeBanner,
	claudeComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	dim,
	during,
	inputRow,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import { SignInPage } from './components/sign-in-page/SignInPage';
import styles from './TabsWindow.module.css';

/** The story of the Tabs: the person drags the page beside the Agent and the file below it, and then
 * watches the Agent change both. */
const STORY = tellStory(
	{
		goes: 700,
		grabs: 700,
		drags: 150,
		drops: 1500,
		goesAgain: 500,
		grabsAgain: 700,
		dragsAgain: 150,
		dropsAgain: 1300,
		edits: 900,
		done: 1300,
	},
	{ still: 'done', rest: 3000 },
);
const { at, cue, clock: counting, track } = STORY;

const AGENT = 'Build the sign-in page';
const FILE = 'SignIn.tsx';
const PAGE = 'localhost:5173';

const AGENT_ROWS: readonly TerminalRow[] = [
	...claudeBanner('~/code/shop-worktrees/passkeys'),
	inputRow`${dim('❯')} Let people sign in with a passkey.`,
	BLANK,
	textRow(dim('  Read 3 files')),
	BLANK,
	...during(cue('edits', 'done'), [row`${dim('⏺')} Editing ${bold('1')} file +1 -2…`, BLANK]),
	...during(cue('done'), [
		textRow('⏺ One button does it now, no password.'),
		BLANK,
		row`${toned('claude', '✻')} ${dim('Cooked for 1m 24s · done 9:58 AM')}`,
	]),
	...during(cue('start', 'done'), [
		row`${spinner('claude')} ${toned('claude', 'Simmering…')} ${dim('(')}${clock(counting('start', 'done', 50, 34))}${dim(')')}`,
	]),
];

const BEFORE = [
	'export function SignIn() {',
	'\treturn (',
	'\t\t<Card title="Welcome back">',
	'\t\t\t<EmailField />',
	'\t\t\t<PasswordField />',
	'\t\t\t<Button onClick={signIn}>Sign in</Button>',
	'\t\t</Card>',
	'\t);',
	'}',
] as const;
const AFTER = [
	'export function SignIn() {',
	'\treturn (',
	'\t\t<Card title="Welcome back">',
	'\t\t\t<EmailField />',
	'\t\t\t<PasskeyButton />',
	'\t\t</Card>',
	'\t);',
	'}',
] as const;

const STATE = track('working', ['done', 'done']);

/**
 * The desktop application with three Tabs in one row, an Agent, a file and a web page: the person drags
 * the page to the right half and the file under the Agent, and all three stand side by side while the
 * Agent works. It is a picture labelled by `label`.
 */
export function TabsWindow({ label }: { label: string }): ReactElement {
	return (
		<Figure story={STORY}>
			<div className={styles['scale']}>
				<DesktopWindow
					label={label}
					size='fit'
					pointer={
						<Pointer
							places={track(
								'away',
								[['goes', -500], 'rest'],
								['goes', 'page-tab'],
								['drags', 'right-half'],
								['goesAgain', 'file-tab'],
								['dragsAgain', 'lower-half'],
								[['dropsAgain', 400], 'away'],
							)}
							presses={[at('grabs'), at('grabsAgain')]}
							carries={[
								{ name: PAGE, cue: cue('drags', 'drops') },
								{ name: FILE, cue: cue('dragsAgain', 'dropsAgain') },
							]}
						/>
					}
				>
					<div className={styles['areas']}>
						<div className={styles['column']}>
							<div className={styles['area']}>
								<div
									className={styles['strip']}
									data-cut=''
									data-cue={cueOf(cue('start', 'drops'))}
								>
									<DesktopTabStrip
										sidebarHidden
										tabs={[
											{ title: AGENT, state: STATE, active: true },
											{ title: FILE, file: 'react', active: false },
											{
												title: PAGE,
												icon: 'globe',
												active: false,
												carried: track('off', ['drags', 'on']),
												place: 'page-tab',
											},
										]}
									/>
								</div>
								<div className={styles['strip']} data-cut='' data-cue={cueOf(cue('drops'))}>
									<DesktopTabStrip
										sidebarHidden
										end='area'
										tabs={[
											{ title: AGENT, state: STATE, active: true },
											{
												title: FILE,
												file: 'react',
												active: false,
												carried: track('off', ['dragsAgain', 'on']),
												place: 'file-tab',
												cue: cue('start', 'dropsAgain'),
											},
										]}
									/>
								</div>
								<DesktopPanel
									title={AGENT}
									state={STATE}
									focus={track('on', ['drops', 'off'])}
									alone
									rows={AGENT_ROWS}
									pinned={claudeComposer(
										[CLAUDE_INPUT],
										[
											...during(cue('start', 'done'), [CLAUDE_WORKING]),
											...during(cue('done'), [CLAUDE_READY]),
										],
									)}
								/>
								<span className={styles['rightHalf']} data-place='right-half' />
								<span className={styles['lowerHalf']} data-place='lower-half' />
								<DesktopDropBox
									side='right'
									title={PAGE}
									icon={{ codicon: 'globe' }}
									cue={cue(['drags', 350], 'drops')}
								/>
								<DesktopDropBox
									side='below'
									title={FILE}
									icon={{ file: 'react' }}
									cue={cue(['dragsAgain', 350], 'dropsAgain')}
								/>
							</div>
							<div className={styles['area']} data-cut='' data-cue={cueOf(cue('dropsAgain'))}>
								<DesktopTabStrip
									capped
									end='area'
									tabs={[{ title: FILE, file: 'react', active: true }]}
								/>
								<div className={styles['file']}>
									<div
										className={styles['version']}
										data-cut=''
										data-cue={cueOf(cue('start', ['edits', 700]))}
									>
										<DesktopEditor lines={BEFORE} cursor={6} />
									</div>
									<div
										className={styles['version']}
										data-cut=''
										data-cue={cueOf(cue(['edits', 700]))}
									>
										<DesktopEditor lines={AFTER} cursor={5} />
									</div>
								</div>
							</div>
						</div>
						<div className={styles['area']} data-cut='' data-cue={cueOf(cue('drops'))}>
							<DesktopTabStrip
								capped={track('on', ['dropsAgain', 'off'])}
								end='last-area'
								tabs={[{ title: PAGE, icon: 'globe', active: true }]}
							/>
							<DesktopPagePanel address={`${PAGE}/sign-in`} alone>
								<SignInPage before={cue('start', ['edits', 900])} after={cue(['edits', 900])} />
							</DesktopPagePanel>
						</div>
					</div>
					<DesktopFloatingOffer cue={cue('drags', 'drops')} />
					<DesktopFloatingOffer cue={cue('dragsAgain', 'dropsAgain')} />
				</DesktopWindow>
			</div>
		</Figure>
	);
}
