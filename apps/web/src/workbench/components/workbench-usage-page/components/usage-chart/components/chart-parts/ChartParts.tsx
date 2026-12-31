import * as React from 'react';

import type { UsageColor } from '../../../../model/usage-colors';
import styles from './ChartParts.module.css';

interface ChartPart {
	readonly color: UsageColor;
	readonly path: string;
	/** The part from the ground on, for when its name is pointed at. */
	readonly alone?: string;
}

interface ChartPartsProps {
	/** Whether they are areas below a curve, which are lighter than what stands apart. */
	readonly areas: boolean;
	readonly parts: readonly ChartPart[];
}

/** The parts of the chart, each in its color. */
export const ChartParts = React.memo(function ChartParts({
	areas,
	parts,
}: ChartPartsProps): React.ReactNode {
	return parts.map(({ alone, color, path }) => (
		<React.Fragment key={color.part}>
			<path
				className={styles['part']}
				d={path}
				data-area={areas ? '' : undefined}
				data-hue={color.hue}
				data-layer={alone === undefined ? '' : 'stacked'}
				data-part={color.part}
				data-step={color.step}
			/>
			{alone === undefined ? null : (
				<path
					className={styles['part']}
					d={alone}
					data-hue={color.hue}
					data-layer='alone'
					data-part={color.part}
					data-step={color.step}
				/>
			)}
		</React.Fragment>
	));
});
