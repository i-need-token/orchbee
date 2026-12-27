import type { ReactNode } from 'react';

import styles from './SidebarCardFrame.module.css';

interface SidebarCardFrameProps {
	/** What stands under the title, in the head. */
	readonly children?: ReactNode;
	/** The card's lines, each a label with its value; none leaves the head alone. */
	readonly lines: ReactNode;
	readonly title: string;
}

/** The card of a row or a tile: its whole title over what else there is to know, each fact on a line of its own. */
export function SidebarCardFrame({ children, lines, title }: SidebarCardFrameProps): ReactNode {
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
