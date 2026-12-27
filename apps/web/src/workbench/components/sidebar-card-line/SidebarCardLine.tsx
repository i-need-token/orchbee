import type { ReactNode } from 'react';

import styles from './SidebarCardLine.module.css';

interface SidebarCardLineProps {
	readonly children: ReactNode;
	readonly label: string;
}

/** One fact of a card: its label, then its value. */
export function SidebarCardLine({ children, label }: SidebarCardLineProps): ReactNode {
	return (
		<>
			<dt className={styles['label']}>{label}</dt>
			<dd className={styles['value']}>{children}</dd>
		</>
	);
}
