import type { ReactElement } from 'react';

import { cueOf } from '../../../../../../../figure/figure-attributes';
import type { Cue } from '../../../../../../../figure/tellStory';
import styles from './OrdersPage.module.css';

// An invented shop's page of its orders over two weeks. The numbers agree with each other: the days
// add up to the revenue, and the revenue over the orders is the average.
const FIGURES = [
	{ name: 'Revenue', value: '$48,210', change: '+12%' },
	{ name: 'Orders', value: '1,284', change: '+8%' },
	{ name: 'Average order', value: '$37.55', change: '+4%' },
] as const;
const DAYS = [
	2910, 3240, 2780, 3050, 3480, 3920, 3310, 2960, 3370, 3640, 3590, 4120, 4480, 3360,
] as const;
const FIRST_DAY = 10;
const ORDERS = [
	{ number: '#4821', customer: 'Mia Torres', status: 'Paid', total: '$64.00' },
	{ number: '#4820', customer: 'Noah Kim', status: 'Paid', total: '$28.50' },
	{ number: '#4819', customer: 'Lena Vogt', status: 'Sent', total: '$112.00' },
] as const;

// The chart in its own pixels: the plot between the dollar labels and the right edge, 5,000 dollars
// high.
const WIDTH = 483;
const HEIGHT = 128;
const LEFT = 32;
const BASE = 106;
const TOP = 6;
const SLOT = (WIDTH - LEFT) / DAYS.length;
const BAR = 18;
const ROUND = 4;

const middleOf = (day: number): number => LEFT + SLOT * (day + 0.5);
const heightOf = (dollars: number): number => BASE - ((BASE - TOP) * dollars) / 5000;

const LINE = DAYS.map(
	(dollars, day) =>
		`${day === 0 ? 'M' : 'L'}${middleOf(day).toFixed(1)} ${heightOf(dollars).toFixed(1)}`,
).join('');
const LAST = DAYS.length - 1;

/** A bar with a rounded top on the base line. */
function barOf(dollars: number, day: number): string {
	const left = middleOf(day) - BAR / 2;
	const right = left + BAR;
	const top = heightOf(dollars);
	return [
		`M${left.toFixed(1)} ${String(BASE)}V${(top + ROUND).toFixed(1)}`,
		`Q${left.toFixed(1)} ${top.toFixed(1)} ${(left + ROUND).toFixed(1)} ${top.toFixed(1)}`,
		`H${(right - ROUND).toFixed(1)}`,
		`Q${right.toFixed(1)} ${top.toFixed(1)} ${right.toFixed(1)} ${(top + ROUND).toFixed(1)}`,
		`V${String(BASE)}Z`,
	].join('');
}

/**
 * The page of the invented shop: its revenue by day, first as a line (`line`), then as a bar for each
 * day (`bars`). While the person picks it (`picked`), the section shows the browser's own highlight
 * with its name and its size. The figure's pointer knows the section as `chart`.
 */
export function OrdersPage({
	line,
	bars,
	picked,
}: {
	line: Cue;
	bars: Cue;
	picked: Cue;
}): ReactElement {
	return (
		<div className={styles['page']}>
			<div className={styles['head']}>
				<span className={styles['title']}>Orders</span>
				<span className={styles['range']}>Dec 10 – Dec 23</span>
			</div>
			<div className={styles['figures']}>
				{FIGURES.map(({ name, value, change }) => (
					<span className={styles['figure']} key={name}>
						<span className={styles['name']}>{name}</span>
						<span className={styles['value']}>
							{value}
							<span className={styles['change']}>{change}</span>
						</span>
					</span>
				))}
			</div>
			<div className={styles['revenue']} data-place='chart'>
				<span className={styles['section']}>Revenue</span>
				<div className={styles['chart']}>
					<svg viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
						{[0, 2000, 4000].map((dollars) => (
							<g key={dollars}>
								<path
									className={styles['grid']}
									d={`M${String(LEFT)} ${heightOf(dollars).toFixed(1)}H${String(WIDTH)}`}
								/>
								<text className={styles['tick']} x={0} y={heightOf(dollars) + 4}>
									{dollars === 0 ? '$0' : `$${String(dollars / 1000)}K`}
								</text>
							</g>
						))}
						{[0, 4, 8, 12].map((day) => (
							<text className={styles['day']} key={day} x={middleOf(day)} y={HEIGHT - 4}>
								{`Dec ${String(FIRST_DAY + day)}`}
							</text>
						))}
					</svg>
					<svg
						className={styles['plot']}
						viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
						data-cue={cueOf(line)}
					>
						<path className={styles['line']} d={LINE} />
						<circle
							className={styles['end']}
							cx={middleOf(LAST)}
							cy={heightOf(DAYS[LAST] ?? 0)}
							r={4}
						/>
					</svg>
					<svg
						className={styles['plot']}
						viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
						data-grows=''
						data-cue={cueOf(bars)}
					>
						<path className={styles['bar']} d={DAYS.map(barOf).join('')} />
					</svg>
				</div>
				<span className={styles['picked']} data-cue={cueOf(picked)}>
					<span className={styles['tag']}>
						<b>section</b>.revenue <i>483 × 160</i>
					</span>
				</span>
			</div>
			<div className={styles['orders']}>
				<span className={styles['section']}>Latest orders</span>
				{ORDERS.map(({ number, customer, status, total }) => (
					<span className={styles['order']} key={number}>
						<span className={styles['number']}>{number}</span>
						<span>{customer}</span>
						<span className={styles['status']}>{status}</span>
						<span className={styles['total']}>{total}</span>
					</span>
				))}
			</div>
		</div>
	);
}
