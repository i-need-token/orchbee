import type { ReactNode } from 'react';

import styles from './SearchError.module.css';

/** VS Code's error under the search box: why its text could not be searched. */
export function SearchError({
	children,
	id,
}: {
	readonly children: ReactNode;
	readonly id: string;
}): ReactNode {
	return (
		<p className={styles['root']} id={id}>
			{children}
		</p>
	);
}
