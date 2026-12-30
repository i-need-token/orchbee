import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './LimitLegend.module.css';

interface LimitLegendProps {
	/** What stands at the end of the line. */
	readonly children?: ReactNode;
}

/** What the bar and the line of a meter and a ring stand for, and what one past the other means. */
export function LimitLegend({ children }: LimitLegendProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<p className={styles['keys']}>
				<svg aria-hidden='true'>
					<rect
						className={styles['tone']}
						data-limit-tone='used'
						height='100%'
						rx={2}
						width='100%'
					/>
				</svg>
				{intl.formatMessage(usagePageMessages.quotaUsed)}
				<svg aria-hidden='true' data-line=''>
					<rect
						className={styles['tone']}
						data-limit-tone='time'
						height='100%'
						rx={1}
						width='100%'
					/>
				</svg>
				{intl.formatMessage(workbenchMessages.limitsTime)}
			</p>
			{children}
			<p>{intl.formatMessage(workbenchMessages.limitsPastTime)}</p>
		</div>
	);
}
