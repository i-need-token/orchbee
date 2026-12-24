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
 * An Agent's product mark at the end of its desktop sidebar row, in the box the product gives it,
 * or `inline` at the text's size at the end of a folded Workspace's second line, at full strength
 * on the current row (`current`, and `currents` while a script plays the figure); or `large`, 44 px
 * at full strength, on the page itself.
 */
export function AgentMark({
	drawing,
	inline = false,
	current = false,
	currents,
	large = false,
}: {
	drawing: AgentMarkDrawing;
	inline?: boolean;
	current?: boolean;
	currents?: string | undefined;
	large?: boolean;
}): ReactElement {
	const gradientId = useId();
	const { paint } = drawing;
	return (
		<span
			className={styles['mark']}
			data-current={current || large ? '' : undefined}
			data-currents={currents}
			data-inline={inline ? '' : undefined}
			data-large={large ? '' : undefined}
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
