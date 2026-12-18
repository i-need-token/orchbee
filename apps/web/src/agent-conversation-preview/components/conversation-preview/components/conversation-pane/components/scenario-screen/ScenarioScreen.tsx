import type { ReactNode } from 'react';

import styles from './ScenarioScreen.module.css';

interface ScenarioScreenProps {
	/** The rows the made-up Agent draws. */
	readonly rows: readonly string[];
}

/** What a made-up Agent draws itself, as rows of text in the monospace of its screen. */
export function ScenarioScreen({ rows }: ScenarioScreenProps): ReactNode {
	return <pre className={styles['root']}>{rows.join('\n')}</pre>;
}
