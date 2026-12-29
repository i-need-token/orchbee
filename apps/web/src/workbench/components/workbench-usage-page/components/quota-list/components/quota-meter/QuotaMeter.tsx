import { useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { UsageWindow } from '../../../../model/usageAccounts';
import { formatReset } from '../../../../utils/time-format';
import { formatShare } from '../../../../utils/usage-format';
import styles from './QuotaMeter.module.css';

interface QuotaMeterProps {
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

/** Below a tenth left, a person may want to change their plans. */
const SCARCE = 0.9;
/** Stands where nothing is known. */
const NOTHING = '–';

/** The cells of one allowance: how much of it and of its time is gone, and when it starts again. */
export function QuotaMeter({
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
	const gone =
		span === null ? null : Math.min(1, Math.max(0, (now - span.from) / (span.to - span.from)));
	const share = used === null ? NOTHING : `${estimated ? '~' : ''}${formatShare(intl, used)}`;
	const said = (
		<>
			<span className={styles['level']}>
				<svg aria-hidden='true' className={styles['meter']}>
					<rect className={styles['whole']} height='100%' rx={3} width='100%' />
					{used === null || used === 0 ? null : (
						<rect
							className={styles['used']}
							height='100%'
							rx={3}
							width={`${Math.min(1, used) * 100}%`}
						/>
					)}
					{gone === null ? null : (
						<svg overflow='visible' x={`${gone * 100}%`}>
							<rect className={styles['gone']} height={10} rx={1} width={2} x={-1} y={-2} />
						</svg>
					)}
				</svg>
			</span>
			<span className={styles['share']}>{share}</span>
			<span className={styles['reset']}>
				{span === null ? '' : formatReset(intl, span.to, now)}
			</span>
		</>
	);
	const scarce = used !== null && used >= SCARCE ? '' : undefined;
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
