import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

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
 * How much of an allowance is used as a bar, with a line across it where its time stands. What the two
 * stand for shows once the pointer rests on them, and for a tap.
 */
export function LimitMeter({ half, now, window }: LimitMeterProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const { estimated = false, span, used } = window;
	const [fill, gone] = [limitFill(window, now), timeGone(span, now)];
	const tone = fill?.tone ?? 'used';
	const about = estimated ? '~' : '';
	const bar =
		used === null
			? null
			: intl.formatMessage(USED[tone], { share: `${about}${formatShare(intl, used)}` });
	const time =
		gone === null
			? null
			: intl.formatMessage(workbenchMessages.limitsTimeGone, { share: formatShare(intl, gone) });
	const words = [bar, time].filter((each) => each !== null);
	return (
		<Tooltip disabled={words.length === 0} disableHoverablePopup open={open} onOpenChange={setOpen}>
			<TooltipTrigger
				closeOnClick={false}
				render={
					<span
						aria-label={intl.formatList(words, { style: 'narrow', type: 'conjunction' })}
						className={styles['root']}
						data-slot='limit-meter'
						role='img'
					/>
				}
				onPointerUp={({ pointerType }) => {
					if (pointerType !== 'mouse') setOpen(true);
				}}
			>
				<span className={styles['meter']}>
					<svg>
						{fill === null ? null : (
							<rect
								className={styles['tone']}
								data-limit-tone={fill.tone}
								height='100%'
								rx={ROUND}
								style={
									{ '--ob-comp-limit-share': `${fill.to * 100}%` } satisfies React.CSSProperties
								}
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
			</TooltipTrigger>
			<TooltipContent side='bottom'>
				<LimitTip bar={bar} half={half} time={time} tone={tone} />
			</TooltipContent>
		</Tooltip>
	);
}
