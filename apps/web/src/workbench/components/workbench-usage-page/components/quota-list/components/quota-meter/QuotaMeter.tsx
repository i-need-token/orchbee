import { useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { LimitMeter } from '../../../../../limit-meter/LimitMeter';
import { isLimitScarce } from '../../../../../limit-meter/utils/isLimitScarce';
import type { UsageWindow } from '../../../../model/usageAccounts';
import { formatReset } from '../../../../utils/time-format';
import { formatShare } from '../../../../utils/usage-format';
import styles from './QuotaMeter.module.css';

interface QuotaMeterProps {
	/** Whose allowance it is. */
	readonly agent: string;
	/** What a press does. */
	readonly label: string;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** Whether the page shows this time. */
	readonly shown: boolean;
	/** Null where the account has none of this length. */
	readonly window: UsageWindow | null;
	readonly onShow: () => void;
}

/** Stands where nothing is known. */
const NOTHING = '–';

/** The cells of one allowance: how much of it and of its time is gone, and when it starts again. */
export function QuotaMeter({
	agent,
	label,
	now,
	onShow,
	shown,
	window,
}: QuotaMeterProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	if (window === null) {
		return (
			<span className={styles['cell']} role='cell'>
				<span className={styles['none']}>{NOTHING}</span>
			</span>
		);
	}
	const { estimated, span, used } = window;
	const share = used === null ? NOTHING : `${estimated ? '~' : ''}${formatShare(intl, used)}`;
	const said = (
		<>
			<span className={styles['level']}>
				<LimitMeter agent={agent} now={now} window={window} />
			</span>
			<span className={styles['share']}>{share}</span>
			<span className={styles['reset']}>
				{span === null ? '' : formatReset(intl, span.to, now)}
			</span>
		</>
	);
	const scarce = isLimitScarce(used) ? '' : undefined;
	return (
		<span className={styles['cell']} role='cell'>
			{span === null ? (
				<span className={styles['allowance']} data-scarce={scarce}>
					{said}
				</span>
			) : (
				<button
					aria-description={label}
					aria-pressed={shown}
					className={styles['allowance']}
					data-scarce={scarce}
					type='button'
					onClick={onShow}
				>
					{said}
				</button>
			)}
		</span>
	);
}
