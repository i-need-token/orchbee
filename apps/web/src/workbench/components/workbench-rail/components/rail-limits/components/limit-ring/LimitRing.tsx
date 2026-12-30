import type * as React from 'react';

import { limitHue } from '../../../../../limit-meter/utils/limitHue';
import { limitLayers } from '../../../../../limit-meter/utils/limitLayers';
import type { UsageWindow } from '../../../../../workbench-usage-page/model/usageAccounts';
import styles from './LimitRing.module.css';

interface LimitRingProps {
	/** Whose account it is, which has its color. */
	readonly agent: string | null;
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
/** The mark at a gauge's end is a dot, and stands as far from the use before it, in pixels. */
const MARK = 0.5;
const GAP = 4.25;

/** Where a gauge begins and ends, in degrees clockwise from the top. */
interface Gauge {
	readonly from: number;
	readonly to: number;
}

const LEFT: Gauge = { from: 180 + OPENING, to: 360 - OPENING };
const RIGHT: Gauge = { from: 180 - OPENING, to: OPENING };
const ROUND: Gauge = { from: 180 + OPENING, to: 540 - OPENING };
const UNKNOWN = { span: null, told: null, used: null } as const;

/** How long a pixel is as a share of `gauge`. */
function pixelOf({ from, to }: Gauge): number {
	return 180 / (Math.abs(to - from) * Math.PI * RADIUS);
}

/** The part of a gauge from one share of it to another. */
function arc({ from, to }: Gauge, start: number, end: number): string {
	const at = (share: number): string => {
		const angle = ((from + (to - from) * share) * Math.PI) / 180;
		return `${SIZE / 2 + RADIUS * Math.sin(angle)} ${SIZE / 2 - RADIUS * Math.cos(angle)}`;
	};
	const large = Math.abs(to - from) * (end - start) > 180 ? 1 : 0;
	return `M${at(start)}A${RADIUS} ${RADIUS} 0 ${large} ${to > from ? 1 : 0} ${at(end)}`;
}

/**
 * An account's allowances as a ring around its Agent's mark: the short one its left half and the long
 * one its right half, both filled from the bottom, so that their levels compare. One alone goes all
 * the way round.
 */
export function LimitRing({ agent, children, now, windows }: LimitRingProps): React.ReactNode {
	const [short = UNKNOWN, long] = [windows[0], windows.length > 1 ? windows.at(-1) : undefined];
	const gauges =
		long === undefined
			? [{ gauge: ROUND, window: short }]
			: [
					{ gauge: LEFT, window: short },
					{ gauge: RIGHT, window: long },
				];
	return (
		<span
			className={styles['root']}
			style={
				{
					'--ob-comp-limit-hue': agent === null ? undefined : limitHue(agent),
				} satisfies React.CSSProperties
			}
		>
			<svg aria-hidden='true' strokeWidth={THICK} viewBox={`0 0 ${SIZE} ${SIZE}`}>
				{gauges.flatMap(({ gauge, window }) => {
					const [layers, pixel] = [limitLayers(window, now), pixelOf(gauge)];
					const marked = layers.some(({ tone }) => tone === 'mark');
					const most = marked ? 1 - (MARK + GAP) * pixel : 1;
					return layers.map(({ to, tone }) => (
						<path
							key={`${gauge.to}-${tone}`}
							className={styles['tone']}
							d={
								tone === 'mark'
									? arc(gauge, 1 - MARK * pixel, 1)
									: arc(gauge, 0, tone === 'used' ? Math.min(to, most) : to)
							}
							data-limit-tone={tone}
						/>
					));
				})}
			</svg>
			<span className={styles['middle']}>{children}</span>
		</span>
	);
}
