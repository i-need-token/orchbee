import type * as React from 'react';

import type { UsageWindow } from '../workbench-usage-page/model/usageAccounts';
import styles from './LimitMeter.module.css';
import { limitLayers } from './utils/limitLayers';

interface LimitMeterProps {
	/** The minute it is on the person's clock. */
	readonly now: number;
	readonly window: Pick<UsageWindow, 'span' | 'told' | 'used'>;
}

/** Half of how thick a meter is, in pixels, so that it ends round. */
const ROUND = 3;

/** How much of an allowance is used beside how much of its time is gone, as a bar. */
export function LimitMeter({ now, window }: LimitMeterProps): React.ReactNode {
	return (
		<svg aria-hidden='true' className={styles['meter']}>
			{limitLayers(window, now).map(({ to, tone }) => (
				<rect
					key={tone}
					className={styles['tone']}
					data-limit-tone={tone}
					height='100%'
					rx={ROUND}
					style={{ '--ob-comp-limit-share': `${to * 100}%` } satisfies React.CSSProperties}
				/>
			))}
		</svg>
	);
}
