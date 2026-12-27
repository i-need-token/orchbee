import type { ReactNode } from 'react';

import styles from './SidebarCardLine.module.css';

interface SidebarCardLineProps {
	readonly children: ReactNode;
	/** What can be done with the fact, at the line's end; absent where there is nothing to do. */
	readonly end?: ReactNode;
	readonly label: string;
}

/** One fact of a card: its label, then its value. */
export function SidebarCardLine({ children, end, label }: SidebarCardLineProps): ReactNode {
	return (
		<>
			<dt className={styles['label']}>{label}</dt>
			<dd className={styles['value']}>
				{end === undefined ? (
					children
				) : (
					<div className={styles['ended']}>
						<div className={styles['text']}>{children}</div>
						{end}
					</div>
				)}
			</dd>
		</>
	);
}
