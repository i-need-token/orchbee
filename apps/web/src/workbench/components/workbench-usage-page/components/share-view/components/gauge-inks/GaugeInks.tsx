import type * as React from 'react';

import { limitHue } from '../../../../../limit-meter/utils/limitHue';
import type { LimitLayer } from '../../../../../limit-meter/utils/limitLayers';
import styles from './GaugeInks.module.css';

interface GaugeInksProps {
	/** The Agents whose gauges a picture shows. */
	readonly agents: readonly string[];
}

const TONES: readonly LimitLayer['tone'][] = ['rest', 'time', 'used', 'ahead', 'mark', 'up'];

/** The colors of each Agent's gauges for a picture, and those that a legend has under no name. */
export function GaugeInks({ agents }: GaugeInksProps): React.ReactNode {
	return ['', ...agents].map((agent) => (
		<span
			key={agent}
			data-gauge-of={agent}
			style={
				{
					'--ob-comp-limit-hue': agent === '' ? undefined : limitHue(agent),
				} satisfies React.CSSProperties
			}
		>
			{TONES.map((tone) => (
				<span key={tone} className={styles['tone']} data-limit-tone={tone} />
			))}
		</span>
	));
}
