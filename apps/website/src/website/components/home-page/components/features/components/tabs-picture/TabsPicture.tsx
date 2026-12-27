import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import { DesktopEditor } from '../../../../../desktop-editor/DesktopEditor';
import { DesktopPagePanel } from '../../../../../desktop-page-panel/DesktopPagePanel';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import {
	BLANK,
	dim,
	inputRow,
	row,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import { SignInPage } from './components/sign-in-page/SignInPage';
import styles from './TabsPicture.module.css';

// Titles, code and what the Agent writes are English in every page language.
const AGENT = 'Build the sign-in page';

const AGENT_ROWS: readonly TerminalRow[] = [
	inputRow`${dim('❯')} Let people sign in with a passkey.`,
	BLANK,
	textRow(dim('  Edited 1 file +1 -2')),
	BLANK,
	textRow('⏺ One button does it now, no password.'),
	BLANK,
	row`${toned('claude', '✻')} ${dim('Cooked for 1m 24s')}`,
];

const FILE = [
	'export function SignIn() {',
	'\treturn (',
	'\t\t<Card title="Welcome back">',
	'\t\t\t<EmailField />',
	'\t\t\t<PasskeyButton />',
	'\t\t</Card>',
	'\t);',
	'}',
] as const;

/** Three Areas of the application side by side: an Agent over the file it changed, and beside both the
 * page the file draws. It is a picture labelled by `label`. */
export function TabsPicture({ label }: { label: string }): ReactElement {
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['areas']}>
				<div className={styles['column']}>
					<DesktopArea
						strip={
							<DesktopTabStrip end='area' tabs={[{ title: AGENT, state: 'done', active: true }]} />
						}
					>
						<DesktopPanel title={AGENT} state='done' focus rows={AGENT_ROWS} />
					</DesktopArea>
					<DesktopArea
						strip={
							<DesktopTabStrip
								end='area'
								tabs={[{ title: 'SignIn.tsx', file: 'react', active: true }]}
							/>
						}
					>
						<DesktopEditor lines={FILE} cursor={5} />
					</DesktopArea>
				</div>
				<DesktopArea
					strip={
						<DesktopTabStrip end='area' tabs={[{ title: 'Halden', icon: 'globe', active: true }]} />
					}
				>
					<DesktopPagePanel address='localhost:5173/sign-in' alone>
						<SignInPage />
					</DesktopPagePanel>
				</DesktopArea>
			</div>
		</DesktopCloseUp>
	);
}
