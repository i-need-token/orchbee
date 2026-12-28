import type { ReactElement } from 'react';

import styles from './ClaudeMascot.module.css';

/** The mascot of Claude Code, which it draws beside its name when it starts: three terminal rows of nine
 * cells with its body, its legs and its eyes. */
export function ClaudeMascot(): ReactElement {
	return (
		<svg className={styles['mascot']} viewBox='0 0 18 6' preserveAspectRatio='none'>
			<path
				fill='#d77757'
				d='M3 0H16V2H18V3H16V4H3V3H1V2H3ZM3 4H4V5H3ZM5 4H6V5H5ZM13 4H14V5H13ZM15 4H16V5H15Z'
			/>
			<path fill='#000000' d='M5 1H6V2H5ZM13 1H14V2H13Z' />
		</svg>
	);
}
