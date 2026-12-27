import type { ReactNode } from 'react';

import styles from './CardFrame.module.css';

interface CardFrameProps {
	/** What stands under the title, in the head. */
	readonly children?: ReactNode;
	/** The card's lines, each a label with its value; none leaves the head alone. */
	readonly lines: ReactNode;
	readonly title: string;
}

/** A row's card: its whole title over what else there is to know, each fact on a line of its own. */
export function CardFrame({ children, lines, title }: CardFrameProps): ReactNode {
	return (
		<div className={styles['card']} data-slot='workbench-sidebar-row-card'>
			<div className={styles['head']}>
				<span className={styles['title']}>{title}</span>
				{children}
			</div>
			<dl className={styles['lines']}>{lines}</dl>
		</div>
	);
}
