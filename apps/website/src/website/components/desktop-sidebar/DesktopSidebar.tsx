import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopProjectList, type ListedProject } from '../desktop-project-list/DesktopProjectList';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { ProductIcon, type ProductIconName } from '../product-icon/ProductIcon';
import styles from './DesktopSidebar.module.css';

/**
 * The Sidebar's list of the desktop application: the product's name with the Session switcher, New
 * workspace and Search, then its Projects. The labels of the two fixed rows are product chrome and follow
 * the page language. It is a DesktopWindow's `sidebar`.
 */
export function DesktopSidebar({ projects }: { projects: readonly ListedProject[] }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['sidebar']}>
			<DesktopSidebarControls />
			<div className={styles['fixed']}>
				<FixedRow icon='add' label={t(workbenchMessages.sidebarNewWorkspace)} />
				<FixedRow icon='search' label={t(workbenchMessages.search)} />
			</div>
			<div className={styles['projects']}>
				<DesktopProjectList projects={projects} />
			</div>
		</div>
	);
}

function FixedRow({ icon, label }: { icon: ProductIconName; label: string }): ReactElement {
	return (
		<div className={styles['fixedRow']}>
			<ProductIcon name={icon} />
			<span className={styles['label']}>{label}</span>
		</div>
	);
}
