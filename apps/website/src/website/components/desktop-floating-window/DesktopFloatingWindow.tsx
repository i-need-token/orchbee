import type { ReactElement, ReactNode } from 'react';

import styles from './DesktopFloatingWindow.module.css';

/** The floating window of a Workspace, as large as whatever holds it: a Tab strip of its own (`strip`),
 * then what its Tab shows (`children`). Its edge and its shadow say that it stands over the layout. */
export function DesktopFloatingWindow({
	strip,
	children,
}: {
	strip: ReactNode;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['frame']}>
			{strip}
			{children}
		</div>
	);
}
