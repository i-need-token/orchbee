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

/** A gauge in the rail's slot of 36 px, drawn the way it is filled. */
interface Gauge {
	readonly length: number;
	readonly path: string;
}

/** The ring is as wide as a Project's tile, and its halves stand as far apart as it is thick. */
const THICK = 2.5;
const LEFT: Gauge = { length: 37.4, path: 'M16.67 30.68A12.75 12.75 0 0 1 16.67 5.32' };
const RIGHT: Gauge = { length: 37.4, path: 'M19.33 30.68A12.75 12.75 0 0 0 19.33 5.32' };
const ROUND: Gauge = {
	length: 80.1,
	path: 'M18 5.25A12.75 12.75 0 0 1 18 30.75A12.75 12.75 0 0 1 18 5.25',
};
/** How thick the line of the time across a gauge is. */
const LINE = 1.25;
const UNKNOWN = { span: null, told: null, used: null } as const;

/**
 * An account's allowances as a ring around its Agent's mark: the short one its left half and the long
 * one its right half, both filled from the bottom, so that their levels compare. One alone is a whole
 * ring, filled from the top. Once a person points at it, a line across each shows where its time stands.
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
			<svg aria-hidden='true' strokeWidth={THICK} viewBox='0 0 36 36'>
				{gauges.map(({ gauge: { length, path }, window }) => {
					const [fill, gone] = [limitFill(window, now), timeGone(window.span, now)];
					return (
						<g key={path}>
							<path className={styles['tone']} d={path} data-limit-tone='rest' />
							{fill === null ? null : (
								<path
									className={styles['tone']}
									d={path}
									data-limit-tone={fill.tone}
									pathLength={length}
									strokeDasharray={`${Math.max(THICK, fill.to * length)} ${length}`}
								/>
							)}
							{gone === null ? null : (
								<path
									className={styles['tone']}
									d={path}
									data-limit-tone='time'
									pathLength={length}
									strokeDasharray={`${LINE} ${length}`}
									strokeDashoffset={gone * (LINE - length)}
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
