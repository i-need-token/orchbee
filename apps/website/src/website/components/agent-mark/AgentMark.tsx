import { useId, type ReactElement } from 'react';

import type { AgentMarkDrawing } from './agent-mark-drawings';
import styles from './AgentMark.module.css';

function fillOf(paint: AgentMarkDrawing['paint'], gradientId: string): string {
	switch (paint.kind) {
		case 'text':
			return 'currentColor';
		case 'color':
			return paint.color;
		case 'gradient':
			return `url(#${gradientId})`;
	}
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
	const gradientId = useId();
	const { paint } = drawing;
	return (
		<span className={styles['mark']} data-size={size}>
			<svg viewBox={drawing.viewBox} overflow='visible' aria-hidden='true'>
				{drawing.ground === undefined ? null : (
					<path d={drawing.ground.path} fill={drawing.ground.color} />
				)}
				<path
					d={drawing.path}
					fill={fillOf(paint, gradientId)}
					fillRule={drawing.evenOdd ? 'evenodd' : undefined}
				/>
				{drawing.detail === undefined ? null : (
					<path d={drawing.detail.path} fill={drawing.detail.color} />
				)}
				{paint.kind === 'gradient' ? (
					<defs>
						<linearGradient
							gradientUnits='userSpaceOnUse'
							id={gradientId}
							x1={paint.line[0]}
							y1={paint.line[1]}
							x2={paint.line[2]}
							y2={paint.line[3]}
						>
							{paint.stops.map(([offset, color]) => (
								<stop key={offset} offset={offset} stopColor={color} />
							))}
						</linearGradient>
					</defs>
				) : null}
			</svg>
		</span>
	);
}
