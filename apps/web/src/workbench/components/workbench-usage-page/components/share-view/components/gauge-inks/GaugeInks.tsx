import type * as React from 'react';

import type { LimitFill } from '../../../../../limit-meter/utils/limitFill';
import styles from './GaugeInks.module.css';

const TONES: readonly (LimitFill['tone'] | 'rest' | 'time')[] = [
	'rest',
	'used',
	'ahead',
	'scarce',
	'time',
];

/** The colors of the gauges for a picture. */
export function GaugeInks(): React.ReactNode {
	return TONES.map((tone) => <span key={tone} className={styles['tone']} data-limit-tone={tone} />);
}
