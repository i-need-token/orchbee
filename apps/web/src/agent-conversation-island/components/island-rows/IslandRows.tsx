import type { ReactNode } from 'react';

import styles from './IslandRows.module.css';

interface IslandRowsProps {
	/** The rows of the Agent's screen, as plain text. */
	readonly rows: readonly string[];
}

/**
 * What an Agent's screen showed, as rows of text in its monospace, for an island that shows rows
 * rather than the terminal itself, as those an Agent showed last before it stopped.
 */
export function IslandRows({ rows }: IslandRowsProps): ReactNode {
	return <pre className={styles['root']}>{rows.join('\n')}</pre>;
}
