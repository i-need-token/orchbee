import { useOrchbeeIntl, websiteDemoMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoResume.module.css';

export interface DemoResumeProps {
	readonly tour: DemoTour;
}

/**
 * While the visitor holds the terminal window, the button over its corner that gives it back to
 * the tour.
 */
export function DemoResume({ tour }: DemoResumeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const stage = useSyncExternalStore(tour.subscribe, tour.stage);
	if (!stage.held) return null;
	return (
		<Button className={styles['resume']} onClick={tour.resume}>
			{intl.formatMessage(websiteDemoMessages.terminalResume)}
		</Button>
	);
}
