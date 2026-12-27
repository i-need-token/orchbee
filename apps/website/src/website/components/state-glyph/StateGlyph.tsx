import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing } from '../figure/tellStory';
import styles from './StateGlyph.module.css';

// The Agent states the product shows, in the product's fixed status colors.
export type AgentState = 'working' | 'attention' | 'done' | 'failed' | 'idle';

/** Whose glyph it is: the terminal interface's or the desktop application's. */
type StateGlyphHost = 'terminal' | 'desktop';

/**
 * The product's hexagon status glyph: its color names the state and its shape whether the Agent is
 * at rest, hollow while idle and solid otherwise, wherever it stands and whatever is selected.
 * Working breathes slowly and attention pulses. It takes the colors of the interface it belongs to
 * (`host`): in the terminal interface it keeps one cell of the grid; in the desktop application it
 * takes the product's status colors, 12 px large, or 14 px where it leads an Agent's row (`sign`).
 */
export function StateGlyph({
	state,
	host,
	sign = false,
}: {
	state: Changing<AgentState>;
	host: StateGlyphHost;
	sign?: boolean;
}): ReactElement {
	return (
		<svg
			className={joinClassNames(styles['glyph'], styles[host])}
			viewBox='0 0 14 14'
			data-state={stillOf(state)}
			data-states={trackOf(state)}
			data-sign={sign ? '' : undefined}
			data-turns=''
			aria-hidden='true'
		>
			<path className={styles['fill']} d='M7 1.5 11.76 4.25v5.5L7 12.5 2.24 9.75v-5.5Z' />
			<path className={styles['ring']} d='M7 2 11.33 4.5v5L7 12 2.67 9.5v-5Z' />
		</svg>
	);
}
