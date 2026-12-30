import type * as React from 'react';

import type { UsageColor } from '../../model/usage-colors';
import styles from './PartSwatch.module.css';

/** The color of one part of the chart, beside its name. */
export function PartSwatch({ color }: { readonly color: UsageColor }): React.ReactNode {
	return (
		<svg aria-hidden='true' className={styles['root']} data-hue={color.hue} data-step={color.step}>
			<rect height='100%' rx={2} width='100%' />
		</svg>
	);
}
