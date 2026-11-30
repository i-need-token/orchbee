import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './LocalHistoryDetails.module.css';

interface LocalHistoryDetailsProps {
	readonly date: string;
	/** What the entry came from, or what a person called it. */
	readonly label: string;
}

/** The hover of a local history entry: when it was made, then what it is called. */
export function LocalHistoryDetails({ date, label }: LocalHistoryDetailsProps): ReactNode {
	return (
		<>
			<p className={styles['date']}>
				<ProductIcon name='history' />
				{date}
			</p>
			<p className={styles['label']}>{label}</p>
		</>
	);
}
