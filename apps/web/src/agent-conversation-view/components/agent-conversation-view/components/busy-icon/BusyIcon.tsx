import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './BusyIcon.module.css';

/** The one spinner of something under way, which stands still where motion is reduced. */
export function BusyIcon(): ReactNode {
	return (
		<span className={styles['root']}>
			<ProductIcon name='loading' size='menu-leading' />
		</span>
	);
}
