import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { ProductIcon } from '../product-icon/ProductIcon';
import styles from './DesktopSidebarControls.module.css';

/**
 * The top row of the desktop application's Sidebar: the product's name after the traffic lights, the
 * Session switcher, and at the row's end the button that hides the list. The switcher names the default
 * Session; it is product chrome and follows the page language.
 */
export function DesktopSidebarControls(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['controls']}>
			<span className={styles['name']}>Orchbee</span>
			<span className={styles['switcher']}>
				{t(sessionSwitcherMessages.defaultLabel)}
				<span className={styles['disclosure']}>
					<ProductIcon name='chevron-down' size='disclosure' />
				</span>
			</span>
			<span className={styles['button']}>
				<ProductIcon name='sidebar-left' />
			</span>
		</div>
	);
}
