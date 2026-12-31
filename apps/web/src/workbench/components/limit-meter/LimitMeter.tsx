import type * as React from 'react';

import type { UsageWindow } from '../workbench-usage-page/model/usageAccounts';
import styles from './LimitMeter.module.css';
import { limitFill } from './utils/limitFill';
import { timeGone } from './utils/timeGone';

interface LimitMeterProps {
	/** The minute it is on the person's clock. */
	readonly now: number;
	readonly window: Pick<UsageWindow, 'span' | 'told' | 'used'>;
}

/** Half of how thick a meter is, in pixels, so that it ends round. */
const ROUND = 3;

/** How much of an allowance is used as a bar, with a line across it where its time stands. */
export function LimitMeter({ now, window }: LimitMeterProps): React.ReactNode {
	const [fill, gone] = [limitFill(window, now), timeGone(window.span, now)];
	return (
		<span aria-hidden='true' className={styles['meter']} data-slot='limit-meter'>
			<svg>
				{fill === null ? null : (
					<rect
						className={styles['tone']}
						data-limit-tone={fill.tone}
						height='100%'
						rx={ROUND}
						style={{ '--ob-comp-limit-share': `${fill.to * 100}%` } satisfies React.CSSProperties}
					/>
				)}
			</svg>
			{gone === null ? null : (
				<span
					className={styles['time']}
					data-limit-tone='time'
					style={{ '--ob-comp-limit-share': `${gone * 100}%` } satisfies React.CSSProperties}
				/>
			)}
		</span>
	);
}
