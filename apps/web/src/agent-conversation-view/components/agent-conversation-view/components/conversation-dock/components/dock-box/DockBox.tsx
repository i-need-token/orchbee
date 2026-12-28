import type { ReactNode } from 'react';

import styles from './DockBox.module.css';

interface DockBoxProps {
	/** Whether the box shows only while there is something to answer in it, as where no text goes in. */
	readonly answersOnly?: boolean | undefined;
	readonly children: ReactNode;
	/** The lines above the box, all of which may show nothing. */
	readonly lines: ReactNode;
	/** Whether what the person drags over the view would drop into the box. */
	readonly dragging?: boolean | undefined;
	/** What stands under the box, as the Agent's status line; nothing if left out. */
	readonly under?: ReactNode;
}

/**
 * The one raised place under a conversation, in the column its rows use: the input box, and in it
 * what the Agent asks of the person or a page of its own. What else there is to say of the
 * conversation stands above it in quiet lines, on a tray that shows only while there are any.
 */
export function DockBox({
	answersOnly,
	children,
	dragging,
	lines,
	under,
}: DockBoxProps): ReactNode {
	return (
		<div className={styles['root']} data-answers-only={answersOnly === true ? '' : undefined}>
			<div className={styles['column']}>
				<div className={styles['tray']}>
					<div className={styles['lines']}>{lines}</div>
					<div className={styles['box']} data-dragging={dragging === true ? '' : undefined}>
						{children}
					</div>
				</div>
				{under}
			</div>
		</div>
	);
}
