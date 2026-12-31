import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { LimitFill } from '../../utils/limitFill';
import { RingKey } from './components/ring-key/RingKey';
import styles from './LimitTip.module.css';

interface LimitTipProps {
	/** What the bar stands for, in words. */
	readonly bar: string | null;
	/** Which half of the account's ring shows the same. */
	readonly half: 'left' | 'right' | undefined;
	/** What the line across the bar stands for, in words. */
	readonly time: string | null;
	readonly tone: LimitFill['tone'];
}

/** The marks of one meter, each with what it stands for. */
export function LimitTip({ bar, half, time, tone }: LimitTipProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['root']}>
			{bar === null ? null : (
				<>
					<svg className={styles['bar']}>
						<rect className={styles['tone']} data-limit-tone={tone} height='100%' width='100%' />
					</svg>
					<span>{bar}</span>
				</>
			)}
			{time === null ? null : (
				<>
					<svg className={styles['line']}>
						<rect height='100%' width='100%' />
					</svg>
					<span>{time}</span>
				</>
			)}
			{half === undefined ? null : (
				<>
					<RingKey half={half} />
					<span>{intl.formatMessage(workbenchMessages.limitsRingHalf, { half })}</span>
				</>
			)}
		</span>
	);
}
