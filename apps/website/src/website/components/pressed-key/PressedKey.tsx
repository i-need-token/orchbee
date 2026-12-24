import type { ReactElement } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './PressedKey.module.css';

/** A key, or keys pressed together, as a figure shows that the person presses them: it comes, goes
 * down once and goes. Whatever holds it places it. */
export function PressedKey({ keys, cue }: { keys: string; cue: Cue }): ReactElement {
	return (
		<span className={styles['key']} data-cut='' data-cue={cueOf(cue)}>
			{keys}
		</span>
	);
}
