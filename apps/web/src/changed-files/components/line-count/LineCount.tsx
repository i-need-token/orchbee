import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './LineCount.module.css';

interface LineCountProps {
	/** How many lines changed; null where Git does not count them, as in a picture. */
	readonly lines: { readonly deletions: number | null; readonly insertions: number | null };
	/** Whether the count stands on a selected row, where it takes the colors of Git's states. */
	readonly selected?: boolean;
}

/** How many lines a change adds and removes. */
export function LineCount({
	lines: { deletions, insertions },
	selected = false,
}: LineCountProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (deletions === null || insertions === null || deletions + insertions === 0) return null;
	return (
		<span
			aria-label={intl.formatMessage(gitGraphMessages.linesChanged, { deletions, insertions })}
			className={styles['root']}
			data-selected={selected ? '' : undefined}
			role='img'
		>
			{insertions === 0 ? null : (
				<span className={styles['insertions']}>+{intl.formatNumber(insertions)}</span>
			)}
			{deletions === 0 ? null : (
				<span className={styles['deletions']}>−{intl.formatNumber(deletions)}</span>
			)}
		</span>
	);
}
