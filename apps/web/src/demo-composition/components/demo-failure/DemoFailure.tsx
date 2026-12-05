import { useOrchbeeIntl, websiteDemoMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './DemoFailure.module.css';

export interface DemoFailureProps {
	readonly onReload: () => void;
}

/** Takes the place of a demo Workbench that failed to render; reloading starts the demo again. */
export function DemoFailure({ onReload }: DemoFailureProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<main className={styles['root']} data-slot='demo-failure'>
			<div className={styles['content']}>
				<h1 className={styles['title']}>{intl.formatMessage(websiteDemoMessages.failureTitle)}</h1>
				<p className={styles['description']}>
					{intl.formatMessage(websiteDemoMessages.failureDescription)}
				</p>
				<Button className={styles['action']} onClick={onReload} variant='outline'>
					{intl.formatMessage(websiteDemoMessages.failureReload)}
				</Button>
			</div>
		</main>
	);
}
