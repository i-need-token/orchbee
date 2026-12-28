import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import styles from './LineCounts.module.css';

/** By how many lines a file changed, small beside its name. */
export function LineCounts({ added, removed }: { added: number; removed: number }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<span className={styles['counts']}>
			<span className={styles['added']}>
				{t(agentConversationMessages.linesAdded, { count: added })}
			</span>
			<span className={styles['removed']}>
				{t(agentConversationMessages.linesRemoved, { count: removed })}
			</span>
		</span>
	);
}
