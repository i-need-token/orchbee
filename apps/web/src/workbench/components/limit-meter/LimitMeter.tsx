import type * as React from 'react';

import type { UsageWindow } from '../workbench-usage-page/model/usageAccounts';
import styles from './LimitMeter.module.css';
import { isLimitScarce } from './utils/isLimitScarce';

interface LimitMeterProps {
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** `small` beside other rows' text, `large` where the meter is what one looks at. */
	readonly size: 'large' | 'small';
	readonly window: Pick<UsageWindow, 'span' | 'used'>;
}

/** How thick a meter is, in pixels, and how far the mark of the time stands out of it. */
const SIZES = { large: { out: 2, thick: 6 }, small: { out: 2, thick: 4 } } as const;
const MARK = 2;

/** How much of an allowance is used, with a mark where its time has come to. */
export function LimitMeter({
	now,
	size,
	window: { span, used },
}: LimitMeterProps): React.ReactNode {
	const { out, thick } = SIZES[size];
	const gone =
		span === null ? null : Math.min(1, Math.max(0, (now - span.from) / (span.to - span.from)));
	return (
		<svg
			aria-hidden='true'
			className={styles['meter']}
			data-scarce={isLimitScarce(used) ? '' : undefined}
			data-size={size}
		>
			<rect className={styles['whole']} height='100%' rx={thick / 2} width='100%' />
			{used === null || used === 0 ? null : (
				<rect
					className={styles['used']}
					height='100%'
					rx={thick / 2}
					width={`${Math.min(1, used) * 100}%`}
				/>
			)}
			{gone === null ? null : (
				<svg overflow='visible' x={`${gone * 100}%`}>
					<rect
						className={styles['gone']}
						height={thick + 2 * out}
						rx={MARK / 2}
						width={MARK}
						x={-MARK / 2}
						y={-out}
					/>
				</svg>
			)}
		</svg>
	);
}
