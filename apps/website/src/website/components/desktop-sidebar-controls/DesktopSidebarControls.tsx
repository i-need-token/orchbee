import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../codicon/Codicon';
import styles from './DesktopSidebarControls.module.css';

/**
 * The sidebar button and the Session switcher after it, as the desktop application draws them at
 * the start of its Sidebar's top row, or at the start of its Tab strip while the Sidebar is hidden.
 * The switcher names the default Session; it is product chrome and follows the page language.
 */
export function DesktopSidebarControls(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<span className={styles['controls']}>
			<span className={styles['button']}>
				<Codicon name='layout-sidebar-left' />
			</span>
			<span className={styles['switcher']}>
				{t(sessionSwitcherMessages.defaultLabel)}
				<span className={styles['disclosure']}>
					<Codicon name='chevron-down' size='disclosure' />
				</span>
			</span>
		</span>
	);
}
