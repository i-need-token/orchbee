import type * as React from 'react';

import type { LimitLayer } from '../../../../../limit-meter/utils/limitLayers';
import styles from './GaugeInks.module.css';

const TONES: readonly (LimitLayer['tone'] | 'time')[] = [
	'rest',
	'used',
	'ahead',
	'mark',
	'up',
	'time',
];

/** The colors of the gauges for a picture. */
export function GaugeInks(): React.ReactNode {
	return TONES.map((tone) => <span key={tone} className={styles['tone']} data-limit-tone={tone} />);
}
