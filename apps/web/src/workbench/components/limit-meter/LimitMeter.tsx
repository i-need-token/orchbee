import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type * as React from 'react';

import { MarkTip } from '../mark-tip/MarkTip';
import type { UsageWindow } from '../workbench-usage-page/model/usageAccounts';
import { formatShare } from '../workbench-usage-page/utils/usage-format';
import { LimitTip } from './components/limit-tip/LimitTip';
import styles from './LimitMeter.module.css';
import { limitFill, type LimitFill } from './utils/limitFill';
import { timeGone } from './utils/timeGone';

interface LimitMeterProps {
	/** Which half of the account's ring shows the same; absent where no ring does. */
	readonly half?: 'left' | 'right' | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	readonly window: Partial<Pick<UsageWindow, 'estimated'>> &
		Pick<UsageWindow, 'span' | 'told' | 'used'>;
}

/** Half of how thick a meter is, in pixels, so that it ends round. */
const ROUND = 3;

/** How much is used, and what the bar's color warns of. */
const USED = {
	ahead: workbenchMessages.limitsShareAhead,
	scarce: workbenchMessages.limitsShareScarce,
	used: workbenchMessages.limitsShare,
} satisfies Record<LimitFill['tone'], unknown>;

/**
 * How much of an allowance is used as a bar, with a line across it where its time stands. Pointing at
 * them tells what the two stand for.
 */
export function LimitMeter({ half, now, window }: LimitMeterProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { estimated = false, span, used } = window;
	const [fill, gone] = [limitFill(window, now), timeGone(span, now)];
	const tone = fill?.tone ?? 'used';
	const bar =
		used === null
			? null
			: intl.formatMessage(estimated ? workbenchMessages.limitsShareEstimated : USED[tone], {
					share: formatShare(intl, used),
				});
	const time =
		gone === null
			? null
			: intl.formatMessage(workbenchMessages.limitsTimeGone, { share: formatShare(intl, gone) });
	const words = [bar, time].filter((each) => each !== null);
	return (
		<MarkTip
			mark={
				<span
					aria-label={intl.formatList(words, { style: 'narrow', type: 'conjunction' })}
					className={styles['root']}
					data-slot='limit-meter'
					role='img'
				/>
			}
			tip={words.length === 0 ? null : <LimitTip bar={bar} half={half} time={time} tone={tone} />}
		>
			<span className={styles['meter']}>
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
		</MarkTip>
	);
}
