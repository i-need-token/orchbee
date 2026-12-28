import { useId, type ReactElement } from 'react';

import type { AgentMarkDrawing, AgentMarkGradient } from './agent-mark-drawings';
import styles from './AgentMark.module.css';

type DrawnShapes = Extract<AgentMarkDrawing, { shapes: unknown }>;

function fillOf(paint: string | AgentMarkGradient | undefined, gradientId: string): string {
	if (paint === undefined) return 'currentColor';
	return typeof paint === 'string' ? paint : `url(#${gradientId})`;
}

function Shapes({ drawing: { shapes, viewBox } }: { drawing: DrawnShapes }): ReactElement {
	const gradientId = useId();
	const gradient = shapes.map(({ paint }) => paint).find((paint) => typeof paint === 'object');
	return (
		<svg viewBox={viewBox} overflow='visible' aria-hidden='true'>
			{shapes.map(({ evenOdd, opacity, paint, path }) => (
				<path
					key={path}
					d={path}
					fill={fillOf(paint, gradientId)}
					fillRule={evenOdd === true ? 'evenodd' : undefined}
					opacity={opacity}
				/>
			))}
			{gradient === undefined ? null : (
				<defs>
					<linearGradient
						gradientUnits='userSpaceOnUse'
						id={gradientId}
						x1={gradient.line[0]}
						y1={gradient.line[1]}
						x2={gradient.line[2]}
						y2={gradient.line[3]}
					>
						{gradient.stops.map(([offset, color]) => (
							<stop key={offset} offset={offset} stopColor={color} />
						))}
					</linearGradient>
				</defs>
			)}
		</svg>
	);
}

/**
 * An Agent's product mark, in the box the desktop application gives it; or, among the page's own words,
 * `large`, 44 px, or `word`, as tall as the words beside it.
 */
export function AgentMark({
	drawing,
	size,
}: {
	drawing: AgentMarkDrawing;
	size?: 'large' | 'word';
}): ReactElement {
	return (
		<span className={styles['mark']} data-size={size}>
			{'picture' in drawing ? (
				<img src={drawing.picture} alt='' loading='lazy' decoding='async' />
			) : (
				<Shapes drawing={drawing} />
			)}
		</span>
	);
}
