import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { GitComparedChange } from '../../../../../file-session';
import styles from './GitGraphLineCount.module.css';

interface GitGraphLineCountProps {
	/** How many lines changed; null where Git does not count them, as in a picture. */
	readonly lines: Pick<GitComparedChange, 'deletions' | 'insertions'>;
}

/** How many lines a change adds and removes. */
export function GitGraphLineCount({
	lines: { deletions, insertions },
}: GitGraphLineCountProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (deletions === null || insertions === null || deletions + insertions === 0) return null;
	return (
		<span
			aria-label={intl.formatMessage(gitGraphMessages.linesChanged, { deletions, insertions })}
			className={styles['root']}
			role='img'
		>
			{insertions === 0 ? null : <span>+{intl.formatNumber(insertions)}</span>}
			{deletions === 0 ? null : <span>−{intl.formatNumber(deletions)}</span>}
		</span>
	);
}
