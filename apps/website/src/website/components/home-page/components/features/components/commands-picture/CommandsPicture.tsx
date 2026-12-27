import type { ReactElement } from 'react';

import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopSheet } from '../../../../../desktop-sheet/DesktopSheet';
import { DesktopSplit } from '../../../../../desktop-split/DesktopSplit';
import {
	CLAUDE_INPUT,
	CLAUDE_WORKING,
	claudeComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	codexBlock,
	dim,
	inputRow,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import styles from './CommandsPicture.module.css';

// What the Agents write is English in every page language, in rows as short as a phone's card holds.
const LEAD_ROWS: readonly TerminalRow[] = [
	...codexBlock(row`${dim('›')} Add gift cards. Use Claude too.`),
	BLANK,
	textRow('• Claude can build the page.'),
	BLANK,
	row`${dim('•')} ${bold('Running')} orchbee agent start claude`,
	row`${dim('  │ ')}--task "Build the page"`,
	BLANK,
	row`${spinner('codex')} ${bold('Working')}${dim(' (48s • esc to interrupt)')}`,
];

const PAGE_ROWS: readonly TerminalRow[] = [
	inputRow`${dim('❯')} Build the page`,
	BLANK,
	row`${dim('⏺')} Editing ${bold('2')} files +96…`,
	BLANK,
	row`${spinner('claude')} ${toned('claude', 'Percolating…')} ${dim('(41s)')}`,
];

/** Two Panels, one over the other: Codex runs the command that starts Claude Code, and Claude Code
 * works on what it was given. It is a picture labelled by `label`. */
export function CommandsPicture({ label }: { label: string }): ReactElement {
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['page']}>
				<DesktopSheet>
					<DesktopSplit way='down'>
						<DesktopPanel title='Add gift cards' state='working' focus rows={LEAD_ROWS} />
						<DesktopPanel
							title='Build the page'
							state='working'
							rows={PAGE_ROWS}
							pinned={claudeComposer([CLAUDE_INPUT], [CLAUDE_WORKING])}
						/>
					</DesktopSplit>
				</DesktopSheet>
			</div>
		</DesktopCloseUp>
	);
}
