import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { LimitFill } from '../limit-meter/utils/limitFill';
import styles from './LimitLegend.module.css';

interface LimitLegendProps {
	/** What stands at the end of the line. */
	readonly children?: ReactNode;
}

/** What the bar and the line of a meter and a ring stand for, and what the other colors warn of. */
export function LimitLegend({ children }: LimitLegendProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<p className={styles['keys']}>
				{swatch('used')}
				{intl.formatMessage(usagePageMessages.quotaUsed)}
				{swatch('time')}
				{intl.formatMessage(workbenchMessages.limitsTime)}
			</p>
			{children}
			<p className={styles['keys']}>
				{swatch('ahead')}
				{intl.formatMessage(workbenchMessages.limitsPastTime)}
				{swatch('scarce')}
				{intl.formatMessage(workbenchMessages.limitsScarce)}
			</p>
		</div>
	);
}

function swatch(tone: LimitFill['tone'] | 'time'): ReactNode {
	return (
		<svg aria-hidden='true'>
			<rect className={styles['tone']} data-limit-tone={tone} height='100%' width='100%' />
		</svg>
	);
}
