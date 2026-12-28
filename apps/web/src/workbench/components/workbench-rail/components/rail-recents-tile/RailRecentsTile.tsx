import { ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './RailRecentsTile.module.css';

/**
 * What stands for the Workspaces in no Project among the Projects' tiles: the folder each of them has
 * in the list, on a tile of no color, since every Project's has one.
 */
export function RailRecentsTile(): React.ReactNode {
	return (
		<span className={styles['root']}>
			<ProductIcon name='folder' size='menu-leading' />
		</span>
	);
}
