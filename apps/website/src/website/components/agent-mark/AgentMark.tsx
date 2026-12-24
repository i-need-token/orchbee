import { useId, type ReactElement } from 'react';

import { present, trackOf } from '../figure/figure-attributes';
import type { Flag } from '../figure/tellStory';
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
 * An Agent's product mark at the end of its desktop sidebar row, in the box the product gives it,
 * or `inline` at the text's size at the end of a folded Workspace's second line, at full strength
 * on the current row (`current`); or, among the page's own words and always at full strength,
 * `large`, 44 px, or `word`, as tall as the words beside it.
 */
export function AgentMark({
	drawing,
	inline = false,
	current = false,
	size,
}: {
	drawing: AgentMarkDrawing;
	inline?: boolean;
	current?: Flag;
	size?: 'large' | 'word';
}): ReactElement {
	const gradientId = useId();
	const { paint } = drawing;
	return (
		<span
			className={styles['mark']}
			data-current={size === undefined ? present(current) : ''}
			data-currents={trackOf(current)}
			data-inline={inline ? '' : undefined}
			data-size={size}
		>
			<svg
				viewBox={drawing.viewBox}
				width={inline ? '1em' : undefined}
				height={inline ? '1em' : undefined}
				overflow='visible'
				aria-hidden='true'
			>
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
