import type * as React from 'react';

import { limitFill } from '../../../../../limit-meter/utils/limitFill';
import { timeGone } from '../../../../../limit-meter/utils/timeGone';
import type { UsageWindow } from '../../../../../workbench-usage-page/model/usageAccounts';
import styles from './LimitRing.module.css';

interface LimitRingProps {
	/** What stands in the middle. */
	readonly children: React.ReactNode;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The allowances, the shorter first; none shows an empty ring. */
	readonly windows: readonly Pick<UsageWindow, 'span' | 'told' | 'used'>[];
}

/** The rail's slot and the ring in it, in pixels. */
const SIZE = 36;
const RADIUS = 13.5;
const THICK = 2.25;
/** Half of the opening at the bottom, and at the top between two gauges, in degrees. */
const OPENING = 15;
/** The line of the time across a gauge: how far it reaches to both sides, and its thickness. */
const REACH = 1.75;
const LINE = 1.5;

/** Where a gauge begins and ends, in degrees clockwise from the top. */
interface Gauge {
	readonly from: number;
	readonly to: number;
}

const LEFT: Gauge = { from: 180 + OPENING, to: 360 - OPENING };
const RIGHT: Gauge = { from: 180 - OPENING, to: OPENING };
const ROUND: Gauge = { from: 180 + OPENING, to: 540 - OPENING };
const UNKNOWN = { span: null, told: null, used: null } as const;

/** The point at a share of a gauge, on a circle around the ring's middle. */
function point({ from, to }: Gauge, share: number, radius: number): string {
	const angle = ((from + (to - from) * share) * Math.PI) / 180;
	return `${SIZE / 2 + radius * Math.sin(angle)} ${SIZE / 2 - radius * Math.cos(angle)}`;
}

/** A gauge up to a share of it. */
function arc(gauge: Gauge, share: number): string {
	const { from, to } = gauge;
	const large = Math.abs(to - from) * share > 180 ? 1 : 0;
	const turn = `A${RADIUS} ${RADIUS} 0 ${large} ${to > from ? 1 : 0}`;
	return `M${point(gauge, 0, RADIUS)}${turn} ${point(gauge, share, RADIUS)}`;
}

/**
 * An account's allowances as a ring around its Agent's mark: the short one its left half and the long
 * one its right half, both filled from the bottom, so that their levels compare. One alone goes all
 * the way round. A line across each shows where its time stands.
 */
export function LimitRing({ children, now, windows }: LimitRingProps): React.ReactNode {
	const [short = UNKNOWN, long] = [windows[0], windows.length > 1 ? windows.at(-1) : undefined];
	const gauges =
		long === undefined
			? [{ gauge: ROUND, window: short }]
			: [
					{ gauge: LEFT, window: short },
					{ gauge: RIGHT, window: long },
				];
	return (
		<span className={styles['root']}>
			<svg aria-hidden='true' strokeWidth={THICK} viewBox={`0 0 ${SIZE} ${SIZE}`}>
				{gauges.map(({ gauge, window }) => {
					const [fill, gone] = [limitFill(window, now), timeGone(window.span, now)];
					return (
						<g key={gauge.to}>
							<path className={styles['tone']} d={arc(gauge, 1)} data-limit-tone='rest' />
							{fill === null ? null : (
								<path
									className={styles['tone']}
									d={arc(gauge, fill.to)}
									data-limit-tone={fill.tone}
								/>
							)}
							{gone === null ? null : (
								<path
									className={styles['tone']}
									d={`M${point(gauge, gone, RADIUS - REACH)}L${point(gauge, gone, RADIUS + REACH)}`}
									data-limit-tone='time'
									strokeWidth={LINE}
								/>
							)}
						</g>
					);
				})}
			</svg>
			<span className={styles['middle']}>{children}</span>
		</span>
	);
}
