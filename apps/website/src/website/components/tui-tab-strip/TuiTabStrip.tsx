import type { ReactElement } from 'react';

import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './TuiTabStrip.module.css';

/**
 * The Tab strip of the terminal interface on the product's chrome surface, from the main area's
 * first column: its one selected Tab, filled as the current one with its close button inside the
 * fill, then a cell on the new-Tab button and the button that opens the new-Tab list. A Tab with
 * Agents shows the state of its most urgent one and an unread mark.
 */
export function TuiTabStrip({
	title,
	state,
	unread,
}: {
	title: string;
	state?: AgentState;
	unread?: boolean;
}): ReactElement {
	return (
		<div className={styles['strip']}>
			<span className={styles['tab']}>
				{state === undefined ? null : <StateGlyph state={state} host='terminal' />}
				<span className={styles['label']}>{title}</span>
				{unread === undefined ? null : (
					<span className={styles['unread']} hidden={!unread}>
						•
					</span>
				)}
				<span className={styles['secondary']}>[x]</span>
			</span>
			<span className={styles['secondary']}>[+][v]</span>
		</div>
	);
}
