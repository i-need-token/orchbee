import { Kbd } from '@orchbee/ui/components';
import * as React from 'react';

import styles from './SearchFooter.module.css';

/** One key hint: the keys, and what pressing them does now. */
export interface SearchFooterHint {
	readonly keys: readonly string[];
	readonly label: string;
}

/**
 * The key hints under a search or pick box's list, in order of use. A hint that the width cannot hold
 * whole drops out, with those after it.
 */
export function SearchFooter({
	hints,
}: {
	readonly hints: readonly SearchFooterHint[];
}): React.ReactNode {
	return (
		<div className={styles['root']} data-slot='search-footer'>
			{hints.map(({ keys, label }) => (
				<span className={styles['hint']} key={keys.join(' ')}>
					<span className={styles['keys']}>
						{keys.map((key) => (
							<Kbd key={key}>{key}</Kbd>
						))}
					</span>
					{label}
				</span>
			))}
		</div>
	);
}
