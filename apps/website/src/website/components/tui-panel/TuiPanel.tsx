import type { ReactElement } from 'react';

import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import styles from './TuiPanel.module.css';

/**
 * A Panel of the terminal interface as the product draws a split Tab: its title set into the
 * frame line above it, an Agent's state glyph before the title, and the focus color on its lines
 * and title while it has focus. Panels share their lines: each overlaps the Panel above it by its
 * title's room and the Panel before it by a line, so its window leaves that room above and before
 * its Panels and draws the outer frame over theirs. A Panel `alone` in its Tab is bare, without
 * lines or title, and a `zoomed` Panel shows `zoomBadge` at the other end of its top line. The
 * root carries `data-focus` while the Panel has focus, `data-alone` while it is alone and
 * `data-zoomed` while it is zoomed.
 */
export function TuiPanel({
	title,
	state,
	focus = false,
	alone = false,
	zoomed = false,
	zoomBadge,
	rows,
}: {
	title: string;
	state?: AgentState;
	focus?: boolean;
	alone?: boolean;
	zoomed?: boolean;
	zoomBadge?: string;
	rows: readonly TerminalRow[];
}): ReactElement {
	return (
		<div
			className={styles['cell']}
			data-focus={focus ? '' : undefined}
			data-alone={alone ? '' : undefined}
			data-zoomed={zoomed ? '' : undefined}
		>
			<div className={styles['panel']}>
				<header className={styles['header']}>
					{state === undefined ? null : <StateGlyph state={state} host='terminal' />}
					<span>{title}</span>
				</header>
				{zoomBadge === undefined ? null : <span className={styles['badge']}>{zoomBadge}</span>}
				<TerminalText rows={rows} host='panel' />
			</div>
		</div>
	);
}
