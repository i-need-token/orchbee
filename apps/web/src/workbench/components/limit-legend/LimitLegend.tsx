import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './LimitLegend.module.css';

/** What the two tones of a meter and a ring stand for. */
export function LimitLegend(): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<p className={styles['root']}>
			<svg aria-hidden='true'>
				<rect className={styles['tone']} data-limit-tone='used' height='100%' rx={2} width='100%' />
			</svg>
			{intl.formatMessage(usagePageMessages.quotaUsed)}
			<svg aria-hidden='true'>
				<rect className={styles['tone']} data-limit-tone='time' height='100%' rx={2} width='100%' />
			</svg>
			{intl.formatMessage(workbenchMessages.limitsTime)}
		</p>
	);
}
