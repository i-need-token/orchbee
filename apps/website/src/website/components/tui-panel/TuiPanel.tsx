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
 * lines or title. The root carries `data-focus` while the Panel has focus and `data-alone` while
 * it is alone. `bind` names the scene values script writes into it; `leaf` is the Panel's id when a
 * PanelTree draws it.
 */
export function TuiPanel({
	title,
	state,
	focus = false,
	alone = false,
	rows,
	bind,
	leaf,
}: {
	title: string;
	state?: AgentState;
	focus?: boolean;
	alone?: boolean;
	rows: readonly TerminalRow[];
	bind?: { readonly state?: string; readonly title?: string; readonly rows?: string };
	leaf?: number;
}): ReactElement {
	return (
		<div
			className={styles['cell']}
			data-focus={focus ? '' : undefined}
			data-alone={alone ? '' : undefined}
			data-leaf={leaf}
		>
			<div className={styles['panel']}>
				<header className={styles['header']}>
					{state === undefined ? null : (
						<StateGlyph state={state} bind={bind?.state} host='terminal' />
					)}
					<span data-scene-text={bind?.title}>{title}</span>
				</header>
				<TerminalText rows={rows} host='panel' bind={bind?.rows} />
			</div>
		</div>
	);
}
