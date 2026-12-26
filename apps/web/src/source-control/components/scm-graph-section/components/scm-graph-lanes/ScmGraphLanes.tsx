import { useId, type ReactNode } from 'react';

import { SCM_ROW_HEIGHT } from '../../../../constants/scm-rows';
import { SCM_GRAPH_ROW, type ScmGraphPath } from '../../../../graph/scm-graph-drawing';
import type { ScmGraphRing } from '../../../../graph/scm-graph-rings';
import styles from './ScmGraphLanes.module.css';

interface ScmGraphLanesProps {
	/** The row's circle, which hides the lanes within its reach; null for a row without one. */
	readonly circle: {
		readonly center: number;
		readonly reach: number;
		readonly rings: readonly ScmGraphRing[];
	} | null;
	/** Whether the lanes fade out downwards, as they lead to what is not loaded yet. */
	readonly faded: boolean;
	readonly paths: readonly ScmGraphPath[];
	/** Which path is drawn wide, the lane that leads to an entry's changes; null for none. */
	readonly wide: number | null;
	readonly width: number;
}

const MIDDLE = SCM_ROW_HEIGHT / 2;
/** A lane is a line of the product's icons; the one that leads to an entry's changes is twice it. */
const LANE_WIDTH = 1.5;
const WIDE_LANE_WIDTH = 3;
/** The graph is laid out in rows of VS Code's height, and its lanes stretch to a list row's. */
const STRETCH = `scale(1 ${SCM_ROW_HEIGHT / SCM_GRAPH_ROW})`;

/** The row apart from the reach of its circle, where its lanes show. */
function aroundCircle(center: number, reach: number, width: number): string {
	return (
		`M 0 0 H ${width} V ${SCM_ROW_HEIGHT} H 0 Z ` +
		`M ${center - reach} ${MIDDLE} a ${reach} ${reach} 0 1 0 ${2 * reach} 0 ` +
		`a ${reach} ${reach} 0 1 0 ${-2 * reach} 0 Z`
	);
}

/**
 * The lanes of one row, and its circle, laid out as VS Code's source control graph lays them out and
 * drawn in the product's own line.
 */
export function ScmGraphLanes({
	circle,
	faded,
	paths,
	wide,
	width,
}: ScmGraphLanesProps): ReactNode {
	const clip = useId();
	const lanes = (
		<g transform={STRETCH}>
			{paths.map(({ color, d }, index) => (
				<path
					className={styles['lane']}
					d={d}
					data-color={color}
					key={d}
					strokeWidth={index === wide ? WIDE_LANE_WIDTH : LANE_WIDTH}
				/>
			))}
		</g>
	);
	return (
		<svg
			aria-hidden='true'
			className={styles['root']}
			data-faded={faded ? '' : undefined}
			height={SCM_ROW_HEIGHT}
			width={width}
		>
			{circle === null ? (
				lanes
			) : (
				<>
					<clipPath id={clip}>
						<path clipRule='evenodd' d={aroundCircle(circle.center, circle.reach, width)} />
					</clipPath>
					<g clipPath={`url(#${clip})`}>{lanes}</g>
					{circle.rings.map(({ color, dashed, inner, outer }) =>
						inner === 0 ? (
							<circle
								className={styles['disc']}
								cx={circle.center}
								cy={MIDDLE}
								data-color={color}
								key={outer}
								r={outer}
							/>
						) : (
							<circle
								className={styles['ring']}
								cx={circle.center}
								cy={MIDDLE}
								data-color={color}
								key={outer}
								r={(inner + outer) / 2}
								strokeDasharray={dashed ? '4,2' : undefined}
								strokeWidth={outer - inner}
							/>
						),
					)}
				</>
			)}
		</svg>
	);
}
