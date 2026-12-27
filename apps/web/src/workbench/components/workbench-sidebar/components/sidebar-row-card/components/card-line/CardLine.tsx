import type { ReactNode } from 'react';

import styles from './CardLine.module.css';

interface CardLineProps {
	readonly children: ReactNode;
	readonly label: string;
}

/** One fact of a card: its label, then its value. */
export function CardLine({ children, label }: CardLineProps): ReactNode {
	return (
		<>
			<dt className={styles['label']}>{label}</dt>
			<dd className={styles['value']}>{children}</dd>
		</>
	);
}
