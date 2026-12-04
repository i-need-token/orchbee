import type { ReactElement } from 'react';

import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './TuiTabStrip.module.css';

/**
 * The Tab strip of the terminal interface on the product's chrome surface, from the main area's
 * first column: its one selected Tab, filled as the current one with its close button inside the
 * fill, then a cell on the new-Tab button and the button that opens the new-Tab list. A Tab with
 * Agents shows the state of its most urgent one and an unread mark. `bind` names the scene values
 * script writes into it.
 */
export function TuiTabStrip({
	title,
	state,
	unread,
	bind,
}: {
	title: string;
	state?: AgentState;
	unread?: boolean;
	bind?: { readonly state?: string; readonly unread?: string };
}): ReactElement {
	return (
		<div className={styles['strip']}>
			<span className={styles['tab']}>
				{state === undefined ? null : (
					<StateGlyph state={state} bind={bind?.state} host='terminal' />
				)}
				<span className={styles['label']}>{title}</span>
				{unread === undefined ? null : (
					<span className={styles['unread']} hidden={!unread} data-scene-show={bind?.unread}>
						•
					</span>
				)}
				<span className={styles['secondary']}>[x]</span>
			</span>
			<span className={styles['secondary']}>[+][v]</span>
		</div>
	);
}
